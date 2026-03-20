from transformers import AutoTokenizer, AutoModelForSequenceClassification, pipeline

# Load pysentimiento/bertweet-hate-speech model
MODEL = "pysentimiento/bertweet-hate-speech"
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

# Enter your text here as a list of strings
texts = [
    "Thank you for using our model",
    "I love this community",
    "your mother is a whore",
    "teri maa ka bhosda",
    "i will kill u"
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