const User = require('../models/User');
const UserInteraction = require('../models/UserInteraction');


class UserController {
    async getProfile(req, res) {
        try {
            const user = await User.findById(req.userId).select('-kyberPublicKey -dilithiumPublicKey');
            
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            res.json({
                success: true,
                user
            });
        } catch (error) {
            console.error('❌ Get profile error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch profile',
                error: error.message
            });
        }
    }

    async updateProfile(req, res) {
        try {
            const { username, email } = req.body;
            const updates = {};

            if (username) updates.username = username;
            if (email) updates.email = email;

            const user = await User.findByIdAndUpdate(
                req.userId,
                updates,
                { new: true }
            ).select('-kyberPublicKey -dilithiumPublicKey');

            res.json({
                success: true,
                message: 'Profile updated successfully',
                user
            });
        } catch (error) {
            console.error('❌ Update profile error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to update profile',
                error: error.message
            });
        }
    }

    async getUserById(req, res) {
        try {
            const { id } = req.params;
            const user = await User.findById(id).select('-kyberPublicKey -dilithiumPublicKey');
            
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            res.json({
                success: true,
                user
            });
        } catch (error) {
            console.error('❌ Get user by ID error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch user',
                error: error.message
            });
        }
    }

    async updateMentalHealth(req, res) {
        try {
            const { stressLevel, moodScore, sleepQuality, socialInteraction } = req.body;

            const user = await User.findById(req.userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Update mental health metrics
            if (stressLevel !== undefined) user.mentalHealthMetrics.stressLevel = stressLevel;
            if (moodScore !== undefined) user.mentalHealthMetrics.moodScore = moodScore;
            if (sleepQuality !== undefined) user.mentalHealthMetrics.sleepQuality = sleepQuality;
            if (socialInteraction !== undefined) user.mentalHealthMetrics.socialInteraction = socialInteraction;
            user.mentalHealthMetrics.lastAssessment = Date.now();

            await user.save();

            res.json({
                success: true,
                message: 'Mental health metrics updated',
                mentalHealthMetrics: user.mentalHealthMetrics
            });
        } catch (error) {
            console.error('❌ Update mental health error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to update mental health metrics',
                error: error.message
            });
        }
    }

    async getUserAnalytics(req, res) {
        try {
            console.log('📊 Fetching user analytics...');
            const userId = req.userId;
            const { days = 30 } = req.query; // Default to last 30 days

            // Get user details
            const user = await User.findById(userId).select('-kyberPublicKey -dilithiumPublicKey');
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Get interaction statistics from UserInteraction model
            const interactionStats = await UserInteraction.getUserStats(userId, parseInt(days));

            // Calculate date range
            const startDate = new Date();
            startDate.setDate(startDate.getDate() - parseInt(days));

            // Get detailed breakdown by interaction type
            const interactionBreakdown = await UserInteraction.aggregate([
                {
                    $match: {
                        userId: user._id,
                        createdAt: { $gte: startDate }
                    }
                },
                {
                    $group: {
                        _id: {
                            type: '$interactionType',
                            label: '$contentToxicityLabel'
                        },
                        count: { $sum: 1 },
                        avgToxicity: { $avg: '$contentToxicityScore' },
                        totalWeight: { $sum: '$toxicityWeight' }
                    }
                }
            ]);

            // Calculate toxic vs non-toxic percentages
            const totalInteractions = user.toxicityProfile.totalInteractions;
            const toxicPercentage = totalInteractions > 0 
                ? ((user.toxicityProfile.toxicInteractions / totalInteractions) * 100).toFixed(2)
                : 0;
            const positivePercentage = totalInteractions > 0
                ? ((user.toxicityProfile.positiveInteractions / totalInteractions) * 100).toFixed(2)
                : 0;

            // Get recent interactions (last 20)
            const recentInteractions = await UserInteraction.find({ userId })
                .sort({ createdAt: -1 })
                .limit(20)
                .select('contentType interactionType contentToxicityScore contentToxicityLabel toxicityWeight createdAt metadata')
                .lean();

            // Calculate trend (comparing first half vs second half of period)
            const midPoint = new Date(startDate.getTime() + (Date.now() - startDate.getTime()) / 2);
            
            const firstHalfInteractions = await UserInteraction.countDocuments({
                userId: user._id,
                createdAt: { $gte: startDate, $lt: midPoint },
                contentToxicityLabel: 'offensive'
            });

            const secondHalfInteractions = await UserInteraction.countDocuments({
                userId: user._id,
                createdAt: { $gte: midPoint },
                contentToxicityLabel: 'offensive'
            });

            const trend = firstHalfInteractions > 0
                ? (((secondHalfInteractions - firstHalfInteractions) / firstHalfInteractions) * 100).toFixed(2)
                : 0;

            // Get toxicity score history
            const toxicityHistory = user.toxicityProfile.history.slice(-30).map(h => ({
                date: h.date,
                score: h.score,
                toxicInteractions: h.toxicInteractions,
                positiveInteractions: h.positiveInteractions
            }));

            // Determine user status and recommendation
            let status = 'healthy';
            let recommendation = 'Keep up the positive engagement!';
            
            const currentScore = user.toxicityProfile.currentScore;
            if (currentScore >= 80) {
                status = 'critical';
                recommendation = 'Your feed is heavily filtered. Consider engaging with more positive content to improve your experience.';
            } else if (currentScore >= 60) {
                status = 'warning';
                recommendation = 'Your feed is being adjusted to show more positive content. Try engaging with uplifting posts.';
            } else if (currentScore >= 40) {
                status = 'moderate';
                recommendation = 'Your content consumption is balanced. Continue exploring diverse perspectives.';
            } else if (currentScore >= 20) {
                status = 'good';
                recommendation = 'You\'re engaging well with positive content. Great job!';
            }

            res.json({
                success: true,
                analytics: {
                    // User Overview
                    user: {
                        username: user.username,
                        accountAge: user.accountAge,
                        joinDate: user.createdAt
                    },

                    // Toxicity Profile
                    toxicityProfile: {
                        currentScore: user.toxicityProfile.currentScore,
                        adjustmentLevel: user.toxicityProfile.adjustmentLevel,
                        status: status,
                        recommendation: recommendation,
                        totalInteractions: totalInteractions,
                        toxicInteractions: user.toxicityProfile.toxicInteractions,
                        positiveInteractions: user.toxicityProfile.positiveInteractions,
                        toxicPercentage: parseFloat(toxicPercentage),
                        positivePercentage: parseFloat(positivePercentage),
                        lastUpdated: user.toxicityProfile.lastUpdated,
                        trend: {
                            value: parseFloat(trend),
                            direction: trend > 0 ? 'increasing' : trend < 0 ? 'decreasing' : 'stable',
                            description: trend > 0 
                                ? 'Toxic content consumption is increasing'
                                : trend < 0 
                                    ? 'Toxic content consumption is decreasing'
                                    : 'Toxic content consumption is stable'
                        }
                    },

                    // Feed Filter Info
                    feedFilter: {
                        maxToxicity: user.getFeedFilterCriteria().maxToxicity,
                        description: user.toxicityProfile.adjustmentLevel === 0
                            ? 'No filtering applied'
                            : user.toxicityProfile.adjustmentLevel <= 3
                                ? 'Filtering extreme toxicity'
                                : user.toxicityProfile.adjustmentLevel <= 6
                                    ? 'Filtering high toxicity and boosting positive content'
                                    : 'Heavy filtering - only showing non-toxic content'
                    },

                    // Interaction Statistics (from last N days)
                    interactionStats: {
                        period: `Last ${days} days`,
                        breakdown: interactionBreakdown,
                        byType: interactionStats.interactionStats,
                        byToxicity: interactionStats.toxicityBreakdown
                    },

                    // Recent Activity
                    recentActivity: recentInteractions.map(interaction => ({
                        type: interaction.interactionType,
                        contentType: interaction.contentType,
                        toxicityScore: interaction.contentToxicityScore,
                        toxicityLabel: interaction.contentToxicityLabel,
                        weight: interaction.toxicityWeight,
                        preview: interaction.metadata?.contentPreview,
                        timestamp: interaction.createdAt,
                        impact: interaction.toxicityWeight > 0 
                            ? `Increased toxicity score by ${interaction.toxicityWeight}`
                            : interaction.toxicityWeight < 0
                                ? `Decreased toxicity score by ${Math.abs(interaction.toxicityWeight)}`
                                : 'No impact on toxicity score'
                    })),

                    // Historical Data
                    history: {
                        toxicityScores: toxicityHistory,
                        dataPoints: toxicityHistory.length
                    },

                    // Behavior Analytics
                    behaviorAnalytics: {
                        totalPosts: user.behaviorAnalytics.totalPosts,
                        totalLikes: user.behaviorAnalytics.totalLikes,
                        totalComments: user.behaviorAnalytics.totalComments,
                        avgPostSentiment: user.behaviorAnalytics.avgPostSentiment
                    },

                    // Mental Health Metrics
                    mentalHealth: {
                        stressLevel: user.mentalHealthMetrics.stressLevel,
                        moodScore: user.mentalHealthMetrics.moodScore,
                        sleepQuality: user.mentalHealthMetrics.sleepQuality,
                        socialInteraction: user.mentalHealthMetrics.socialInteraction,
                        lastAssessment: user.mentalHealthMetrics.lastAssessment
                    }
                }
            });

            console.log('✅ User analytics fetched successfully');

        } catch (error) {
            console.error('❌ Get user analytics error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch user analytics',
                error: error.message
            });
        }
    }
}

module.exports = new UserController();

// GET /api/user/analytics?days=30