const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
    postId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Post',
        required: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    username: {
        type: String,
        required: true
    },
    content: {
        type: String,
        required: true,
        maxlength: 500
    },
    isActive: {
        type: Boolean,
        default: true
    },
    
    // AI Analysis for future ML integration
    aiAnalysis: {
        toxicityScore: {
            type: Number,
            min: 0,
            max: 1, // Changed to 0-1 scale to match AI service
            default: 0
        },
        sentimentScore: {
            type: Number,
            min: 0,
            max: 100,
            default: 50
        },
        spamProbability: {
            type: Number,
            min: 0,
            max: 100,
            default: 0
        },
        flaggedContent: {
            type: Boolean,
            default: false
        },
        // NEW: Store detailed AI analysis results
        toxicityLabel: {
            type: String,
            enum: ['offensive', 'not offensive', 'pending'],
            default: 'pending'
        },
        toxicityConfidence: {
            type: Number,
            min: 0,
            max: 1,
            default: 0
        },
        rawScores: {
            type: Map,
            of: Number,
            default: {}
        },
        lastAnalyzed: {
            type: Date,
            default: Date.now
        }
    },

    moderationStatus: {
        status: {
            type: String,
            enum: ['pending', 'approved', 'rejected', 'under_review'],
            default: 'pending'
        },
        moderatedBy: {
            type: String,
            default: 'ai_system'
        },
        moderatedAt: {
            type: Date,
            default: Date.now
        }
    }
}, {
    timestamps: true
});

// NEW: Method to update AI analysis from service response
commentSchema.methods.updateAIAnalysis = function(analysisResult) {
    this.aiAnalysis.toxicityScore = analysisResult.toxicityScore;
    this.aiAnalysis.toxicityLabel = analysisResult.label;
    this.aiAnalysis.toxicityConfidence = analysisResult.confidence;
    this.aiAnalysis.rawScores = analysisResult.rawScores;
    this.aiAnalysis.flaggedContent = analysisResult.isToxic;
    this.aiAnalysis.lastAnalyzed = Date.now();
    
    // Auto-flag toxic comments for moderation
    if (analysisResult.isToxic && analysisResult.toxicityScore > 0.7) {
        if (analysisResult.toxicityScore > 0.9) {
            this.moderationStatus.status = 'under_review';
        }
    }
    
    return this.save();
};

// Indexes for performance
commentSchema.index({ postId: 1 });
commentSchema.index({ userId: 1 });
commentSchema.index({ createdAt: -1 });
commentSchema.index({ 'aiAnalysis.toxicityScore': 1 }); // Updated index
commentSchema.index({ 'moderationStatus.status': 1 });

module.exports = mongoose.model('Comment', commentSchema);