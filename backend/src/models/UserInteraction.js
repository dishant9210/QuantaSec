const mongoose = require('mongoose');

const userInteractionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    contentType: {
        type: String,
        enum: ['post', 'comment'],
        required: true
    },
    contentId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        index: true
    },
    interactionType: {
        type: String,
        enum: ['view', 'like', 'unlike', 'comment', 'share'],
        required: true
    },
    // Store the toxicity score at time of interaction
    contentToxicityScore: {
        type: Number,
        min: 0,
        max: 1,
        required: true
    },
    contentToxicityLabel: {
        type: String,
        enum: ['offensive', 'not offensive'],
        required: true
    },
    // Weight applied to user's toxicity score
    toxicityWeight: {
        type: Number,
        required: true,
        default: 0
    },
    // User's toxicity score after this interaction
    userToxicityScoreAfter: {
        type: Number,
        min: 0,
        max: 100
    },
    // Additional metadata
    metadata: {
        contentPreview: {
            type: String,
            maxlength: 100 // Store first 100 chars for context
        },
        contentAuthor: {
            type: String
        },
        sessionId: {
            type: String // For tracking user sessions
        }
    }
}, {
    timestamps: true // Automatically adds createdAt and updatedAt
});

// Compound indexes for efficient queries
userInteractionSchema.index({ userId: 1, createdAt: -1 });
userInteractionSchema.index({ userId: 1, interactionType: 1, createdAt: -1 });
userInteractionSchema.index({ contentId: 1, contentType: 1 });
userInteractionSchema.index({ userId: 1, contentToxicityLabel: 1 });

// Static method to record an interaction
userInteractionSchema.statics.recordInteraction = async function(data) {
    const {
        userId,
        contentType,
        contentId,
        interactionType,
        contentToxicityScore,
        contentToxicityLabel,
        toxicityWeight,
        userToxicityScoreAfter,
        contentPreview,
        contentAuthor,
        sessionId
    } = data;

    const interaction = new this({
        userId,
        contentType,
        contentId,
        interactionType,
        contentToxicityScore,
        contentToxicityLabel,
        toxicityWeight,
        userToxicityScoreAfter,
        metadata: {
            contentPreview: contentPreview?.substring(0, 100),
            contentAuthor,
            sessionId
        }
    });

    await interaction.save();
    console.log(`📊 Interaction recorded: ${interactionType} on ${contentType} by user ${userId}`);
    return interaction;
};

// Static method to get user interaction statistics
userInteractionSchema.statics.getUserStats = async function(userId, days = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const stats = await this.aggregate([
        {
            $match: {
                userId: mongoose.Types.ObjectId(userId),
                createdAt: { $gte: startDate }
            }
        },
        {
            $group: {
                _id: '$interactionType',
                count: { $sum: 1 },
                avgToxicity: { $avg: '$contentToxicityScore' },
                totalWeight: { $sum: '$toxicityWeight' }
            }
        }
    ]);

    // Count toxic vs non-toxic interactions
    const toxicityBreakdown = await this.aggregate([
        {
            $match: {
                userId: mongoose.Types.ObjectId(userId),
                createdAt: { $gte: startDate }
            }
        },
        {
            $group: {
                _id: '$contentToxicityLabel',
                count: { $sum: 1 }
            }
        }
    ]);

    return {
        interactionStats: stats,
        toxicityBreakdown,
        period: `Last ${days} days`
    };
};

// Static method to get recent interactions for feed algorithm
userInteractionSchema.statics.getRecentInteractions = async function(userId, limit = 50) {
    return await this.find({ userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .select('contentType contentToxicityScore interactionType createdAt');
};

// Instance method to check if interaction increased user toxicity
userInteractionSchema.methods.isNegativeInteraction = function() {
    return this.toxicityWeight > 0;
};

// Instance method to check if interaction decreased user toxicity
userInteractionSchema.methods.isPositiveInteraction = function() {
    return this.toxicityWeight < 0;
};

module.exports = mongoose.model('UserInteraction', userInteractionSchema);