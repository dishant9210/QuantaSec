const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        minlength: 3,
        maxlength: 30
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },
    kyberPublicKey: {
        type: String,
        required: true
    },
    dilithiumPublicKey: {
        type: String,
        required: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    loginChallenge: {
        type: String,
        default: null
    },
    challengeId: {
        type: String,
        default: null
    },
    challengeExpiry: {
        type: Date,
        default: null
    },
    lastLogin: {
        type: Date,
        default: null
    },
    mentalHealthMetrics: {
        stressLevel: { type: Number, default: 5, min: 0, max: 10 },
        moodScore: { type: Number, default: 5, min: 0, max: 10 },
        sleepQuality: { type: Number, default: 5, min: 0, max: 10 },
        socialInteraction: { type: Number, default: 5, min: 0, max: 10 },
        lastAssessment: { type: Date, default: Date.now }
    },
    behaviorAnalytics: {
        totalPosts: { type: Number, default: 0 },
        totalLikes: { type: Number, default: 0 },
        totalComments: { type: Number, default: 0 },
        avgPostSentiment: { type: Number, default: 50, min: 0, max: 100 }
    },
    
    // NEW: Toxicity tracking for sentiment-aware algorithm
    toxicityProfile: {
        // Current user toxicity score (0-100 scale)
        currentScore: {
            type: Number,
            default: 0,
            min: 0,
            max: 100
        },
        
        // Total interactions (views, likes, comments, shares)
        totalInteractions: {
            type: Number,
            default: 0
        },
        
        // Toxic content interactions
        toxicInteractions: {
            type: Number,
            default: 0
        },
        
        // Positive content interactions
        positiveInteractions: {
            type: Number,
            default: 0
        },
        
        // Last updated timestamp
        lastUpdated: {
            type: Date,
            default: Date.now
        },
        
        // Historical data (last 30 days)
        history: [{
            date: {
                type: Date,
                default: Date.now
            },
            score: Number,
            toxicInteractions: Number,
            positiveInteractions: Number
        }],
        
        // Algorithm adjustment level (0-10)
        adjustmentLevel: {
            type: Number,
            default: 0,
            min: 0,
            max: 10
        }
    }
}, {
    timestamps: true
});

// Virtual for account age in days
userSchema.virtual('accountAge').get(function() {
    return Math.floor((Date.now() - this.createdAt) / (1000 * 60 * 60 * 24));
});

// Method to update behavior analytics
userSchema.methods.updateBehaviorAnalytics = function(type, value = 1) {
    switch(type) {
        case 'post':
            this.behaviorAnalytics.totalPosts += value;
            break;
        case 'like':
            this.behaviorAnalytics.totalLikes += value;
            break;
        case 'comment':
            this.behaviorAnalytics.totalComments += value;
            break;
    }
    return this.save();
};

// NEW: Method to update user toxicity score based on interaction
userSchema.methods.updateToxicityScore = function(weightChange) {
    const profile = this.toxicityProfile;
    
    // Increment total interactions
    profile.totalInteractions += 1;
    
    // Track toxic vs positive interactions
    if (weightChange > 0) {
        profile.toxicInteractions += 1;
        // Add weighted change to score
        profile.currentScore = Math.min(100, profile.currentScore + weightChange);
    } else if (weightChange < 0) {
        profile.positiveInteractions += 1;
        // Reduce score (but not below 0)
        profile.currentScore = Math.max(0, profile.currentScore + weightChange);
    }
    
    // Calculate adjustment level (exponential curve)
    if (profile.currentScore >= 80) {
        profile.adjustmentLevel = 10; // Maximum filtering
    } else if (profile.currentScore >= 60) {
        profile.adjustmentLevel = 7;
    } else if (profile.currentScore >= 40) {
        profile.adjustmentLevel = 5;
    } else if (profile.currentScore >= 20) {
        profile.adjustmentLevel = 3;
    } else if (profile.currentScore >= 10) {
        profile.adjustmentLevel = 1;
    } else {
        profile.adjustmentLevel = 0; // No filtering
    }
    
    profile.lastUpdated = Date.now();
    
    // Add to history (keep last 30 days)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const todayEntry = profile.history.find(h => 
        h.date.toDateString() === today.toDateString()
    );
    
    if (todayEntry) {
        todayEntry.score = profile.currentScore;
        todayEntry.toxicInteractions = profile.toxicInteractions;
        todayEntry.positiveInteractions = profile.positiveInteractions;
    } else {
        profile.history.push({
            date: today,
            score: profile.currentScore,
            toxicInteractions: profile.toxicInteractions,
            positiveInteractions: profile.positiveInteractions
        });
    }
    
    // Keep only last 30 days
    if (profile.history.length > 30) {
        profile.history = profile.history.slice(-30);
    }
    
    return this.save();
};

// NEW: Method to get feed filter criteria
userSchema.methods.getFeedFilterCriteria = function() {
    const adjustmentLevel = this.toxicityProfile.adjustmentLevel;
    
    if (adjustmentLevel === 0) {
        return { maxToxicity: 1.0 }; // Show all content
    } else if (adjustmentLevel <= 3) {
        return { maxToxicity: 0.85 }; // Filter extreme toxicity
    } else if (adjustmentLevel <= 6) {
        return { maxToxicity: 0.70 }; // Filter high toxicity
    } else {
        return { maxToxicity: 0.51 }; // Only non-toxic content
    }
};

// Static method to find active users
userSchema.statics.findActive = function() {
    return this.find({ isActive: true });
};

module.exports = mongoose.model('User', userSchema);