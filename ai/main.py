from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from transformers import AutoTokenizer, AutoModelForSequenceClassification, pipeline
import uvicorn
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Hate Speech Detection Service", version="1.0.0")

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global model variables
MODEL_NAME = "Andrazp/multilingual-hate-speech-robacofi"
tokenizer = None
model = None
classifier_pipe = None

# Request/Response Models
class TextAnalysisRequest(BaseModel):
    text: str
    text_id: Optional[str] = None

class BatchAnalysisRequest(BaseModel):
    texts: List[dict]

class AnalysisResponse(BaseModel):
    text_id: Optional[str]
    toxicity_score: float
    is_toxic: bool
    confidence: float
    label: str
    raw_scores: dict

@app.on_event("startup")
async def load_model():
    """Load the hate speech detection model on startup"""
    global tokenizer, model, classifier_pipe
    
    try:
        logger.info(f"🤖 Loading model: {MODEL_NAME}")
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
        model = AutoModelForSequenceClassification.from_pretrained(MODEL_NAME)
        
        classifier_pipe = pipeline(
            "text-classification",
            model=model,
            tokenizer=tokenizer,
            device=-1,
            return_all_scores=True
        )
        
        logger.info("✅ Model loaded successfully")
    except Exception as e:
        logger.error(f"❌ Failed to load model: {e}")
        raise

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "model": MODEL_NAME,
        "model_loaded": classifier_pipe is not None
    }

@app.post("/analyze", response_model=AnalysisResponse)
async def analyze_text(request: TextAnalysisRequest):
    """Analyze single text for hate speech"""
    try:
        if not classifier_pipe:
            raise HTTPException(status_code=503, detail="Model not loaded")
        
        if not request.text or len(request.text.strip()) == 0:
            raise HTTPException(status_code=400, detail="Text cannot be empty")
        
        logger.info(f"🔍 Analyzing text: '{request.text[:50]}...'")
        
        # Get prediction
        results = classifier_pipe(request.text)[0]
        
        # FIXED: Find the label with highest score (offensive vs not offensive)
        top_result = max(results, key=lambda x: x['score'])
        top_label = top_result['label']
        top_score = top_result['score']
        
        # Build raw scores dict
        raw_scores = {result['label']: result['score'] for result in results}
        
        # Toxicity score is the "offensive" probability
        toxicity_score = 0.0
        for result in results:
            if 'offensive' in result['label'].lower() and 'not' not in result['label'].lower():
                toxicity_score = result['score']
                break
        
        is_toxic = toxicity_score > 0.51
        
        logger.info(f"✅ Analysis complete - Label: {top_label}, Toxicity: {toxicity_score:.4f}, Toxic: {is_toxic}")
        
        return AnalysisResponse(
            text_id=request.text_id,
            toxicity_score=round(toxicity_score, 4),
            is_toxic=is_toxic,
            confidence=round(top_score, 4),
            label=top_label,
            raw_scores=raw_scores
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Analysis error: {e}")
        raise HTTPException(status_code=500, detail=f"Analysis failed: {str(e)}")

@app.post("/analyze-batch")
async def analyze_batch(request: BatchAnalysisRequest):
    """Analyze multiple texts in batch for efficiency"""
    try:
        if not classifier_pipe:
            raise HTTPException(status_code=503, detail="Model not loaded")
        
        if not request.texts or len(request.texts) == 0:
            raise HTTPException(status_code=400, detail="Texts list cannot be empty")
        
        logger.info(f"🔍 Batch analyzing {len(request.texts)} texts")
        
        texts_only = [item['text'] for item in request.texts]
        text_ids = [item.get('id') for item in request.texts]
        
        # Batch prediction
        results_batch = classifier_pipe(texts_only)
        
        responses = []
        for idx, (results, text_id) in enumerate(zip(results_batch, text_ids)):
            # FIXED: Find the label with highest score
            top_result = max(results, key=lambda x: x['score'])
            top_label = top_result['label']
            top_score = top_result['score']
            
            # Build raw scores dict
            raw_scores = {result['label']: result['score'] for result in results}
            
            # Toxicity score is the "offensive" probability
            toxicity_score = 0.0
            for result in results:
                if 'offensive' in result['label'].lower() and 'not' not in result['label'].lower():
                    toxicity_score = result['score']
                    break
            
            is_toxic = toxicity_score > 0.51
            
            responses.append({
                "text_id": text_id,
                "toxicity_score": round(toxicity_score, 4),
                "is_toxic": is_toxic,
                "confidence": round(top_score, 4),
                "label": top_label,
                "raw_scores": raw_scores
            })
        
        logger.info(f"✅ Batch analysis complete - {len(responses)} texts processed")
        
        return {
            "success": True,
            "count": len(responses),
            "results": responses
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Batch analysis error: {e}")
        raise HTTPException(status_code=500, detail=f"Batch analysis failed: {str(e)}")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=5002, log_level="info")