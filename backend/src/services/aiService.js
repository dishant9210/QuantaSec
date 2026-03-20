const axios = require('axios');

class AIService {
    constructor() {
        this.aiServiceUrl = 'http://127.0.0.1:5002';
        this.timeout = 30000; // 30 second timeout for AI processing
    }

    /**
     * Analyze single text for hate speech/toxicity
     * @param {string} text - Text to analyze
     * @param {string} textId - Optional ID for tracking (post_id, comment_id)
     * @returns {Promise<Object>} Analysis results
     */
    async analyzeToxicity(text, textId = null) {
        try {
            console.log(`🔍 Analyzing toxicity for text (ID: ${textId})...`);
            
            const response = await axios.post(
                `${this.aiServiceUrl}/analyze`,
                {
                    text: text,
                    text_id: textId
                },
                {
                    timeout: this.timeout,
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            console.log(`✅ Toxicity analysis complete: ${response.data.toxicity_score} (${response.data.label})`);
            
            return {
                success: true,
                textId: response.data.text_id,
                toxicityScore: response.data.toxicity_score,
                isToxic: response.data.is_toxic,
                confidence: response.data.confidence,
                label: response.data.label,
                rawScores: response.data.raw_scores
            };
        } catch (error) {
            console.error('❌ Toxicity analysis error:', error.message);
            
            // Handle specific errors
            if (error.code === 'ECONNREFUSED') {
                throw new Error('AI service is not running. Please start the Python service on port 5002.');
            }
            
            if (error.response) {
                throw new Error(`AI service error: ${error.response.data.detail || error.response.statusText}`);
            }
            
            throw new Error(`Failed to analyze toxicity: ${error.message}`);
        }
    }

    /**
     * Analyze multiple texts in batch for efficiency
     * @param {Array<Object>} texts - Array of {text: string, id: string}
     * @returns {Promise<Object>} Batch analysis results
     */
    async analyzeToxicityBatch(texts) {
        try {
            console.log(`🔍 Batch analyzing ${texts.length} texts...`);
            
            const response = await axios.post(
                `${this.aiServiceUrl}/analyze-batch`,
                {
                    texts: texts
                },
                {
                    timeout: this.timeout * 2, // More time for batch processing
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            console.log(`✅ Batch analysis complete: ${response.data.count} texts processed`);
            
            return {
                success: true,
                count: response.data.count,
                results: response.data.results.map(result => ({
                    textId: result.text_id,
                    toxicityScore: result.toxicity_score,
                    isToxic: result.is_toxic,
                    confidence: result.confidence,
                    label: result.label,
                    rawScores: result.raw_scores
                }))
            };
        } catch (error) {
            console.error('❌ Batch toxicity analysis error:', error.message);
            
            if (error.code === 'ECONNREFUSED') {
                throw new Error('AI service is not running. Please start the Python service on port 5002.');
            }
            
            if (error.response) {
                throw new Error(`AI service error: ${error.response.data.detail || error.response.statusText}`);
            }
            
            throw new Error(`Failed to analyze toxicity batch: ${error.message}`);
        }
    }

    /**
     * Check if AI service is healthy and available
     * @returns {Promise<boolean>}
     */
    async checkHealth() {
        try {
            const response = await axios.get(
                `${this.aiServiceUrl}/health`,
                { timeout: 5000 }
            );
            
            return response.data.model_loaded === true;
        } catch (error) {
            console.error('❌ AI service health check failed:', error.message);
            return false;
        }
    }

    /**
     * Calculate weighted toxicity increment for user interaction tracking
     * Lower toxicity (0.51-0.70) increments slower than higher toxicity (0.71-1.0)
     * 
     * @param {number} toxicityScore - Score from 0 to 1
     * @returns {number} Weighted increment value
     */
    calculateToxicityWeight(toxicityScore) {
        if (toxicityScore <= 0.51) {
            return 0; // Not toxic, no increment
        }
        
        // Exponential scaling for toxic content
        // 0.51-0.60: weight = 1
        // 0.61-0.70: weight = 2
        // 0.71-0.80: weight = 4
        // 0.81-0.90: weight = 7
        // 0.91-1.00: weight = 10
        
        if (toxicityScore <= 0.60) return 1;
        if (toxicityScore <= 0.70) return 2;
        if (toxicityScore <= 0.80) return 4;
        if (toxicityScore <= 0.90) return 7;
        return 10; // Very toxic content
    }

    /**
     * Calculate positive content weight (for reducing user toxicity score)
     * @param {number} toxicityScore - Score from 0 to 1
     * @returns {number} Negative weight (for reduction)
     */
    calculatePositiveWeight(toxicityScore) {
        if (toxicityScore > 0.51) {
            return 0; // Toxic content doesn't reduce score
        }
        
        // The more positive (lower score), the more it reduces toxicity
        // 0.00-0.20: weight = -3 (very positive)
        // 0.21-0.40: weight = -2 (positive)
        // 0.41-0.51: weight = -1 (neutral-positive)
        
        if (toxicityScore <= 0.20) return -3;
        if (toxicityScore <= 0.40) return -2;
        return -1;
    }
}

module.exports = new AIService();