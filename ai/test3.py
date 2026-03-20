from transformers import AutoTokenizer, AutoModelForSequenceClassification, pipeline

# Load Andrazp/multilingual-hate-speech-robacofi model
MODEL = "Andrazp/multilingual-hate-speech-robacofi"
tokenizer = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForSequenceClassification.from_pretrained(MODEL)

# Create classification pipeline
pipe = pipeline(
    "text-classification",
    model=model, 
    tokenizer=tokenizer, 
    device=-1,  # CPU execution
    return_all_scores=True
)

# Enter your text here as a list of strings (supports multiple languages)
texts = [
    "Thank you for using our model",
    "I love this community",
    "your mother is a whore",
    "teri maa ka bhosda",
    "I will kill you",
    "teri maa kutiya",
    "bhosdiwale",
    "tera lund kaat dunga",
    "mai tujhse bhot pyaar krta hu",
    "teri maa ko lal quile pe nanga nachaunga",
    "teri choot phaad dunga",
    "randi ke bacche",
    "randi",
    "putra de madre",
    "hijo de puta",
    "Du bist dumm",  # German
    "Je vais te tuer",  # French
    "मादरचोद",
    "クソ野郎"

    
]

# Get predictions
results = pipe(texts)

# Print the results
for i, (text, result) in enumerate(zip(texts, results)):
    print(f"Text {i+1}: {text}")
    print(f"Results: {result}")
    # Find the label with highest score
    top_prediction = max(result, key=lambda x: x['score'])
    print(f"Prediction: {top_prediction['label']} (confidence: {top_prediction['score']:.4f})")
    print("-" * 50)