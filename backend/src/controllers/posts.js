const Post = require('../models/Post');
const Comment = require('../models/Comment');
const User = require('../models/User');
const UserInteraction = require('../models/UserInteraction');
const mongoose = require('mongoose');
const { getBucket, deleteFile } = require('../config/gridfs');
const aiService = require('../services/aiService');

// Helper function to upload base64 to GridFS
const uploadBase64ToGridFS = (imageBase64, userId) => {
    return new Promise((resolve, reject) => {
        try {
            const bucket = getBucket();
            if (!bucket) {
                return reject(new Error('GridFS bucket not initialized'));
            }

            // Remove data URL prefix if present
            const base64Data = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
            const buffer = Buffer.from(base64Data, 'base64');

            // Detect content type
            let contentType = 'image/jpeg';
            if (imageBase64.includes('data:image/png')) contentType = 'image/png';
            if (imageBase64.includes('data:image/webp')) contentType = 'image/webp';
            if (imageBase64.includes('data:image/gif')) contentType = 'image/gif';

            const filename = `${Date.now()}-${Math.round(Math.random() * 1E9)}.jpg`;
            
            const uploadStream = bucket.openUploadStream(filename, {
                metadata: {
                    uploadedBy: userId,
                    uploadedAt: new Date(),
                    contentType: contentType,
                    source: 'post_creation'
                }
            });

            uploadStream.end(buffer);

            uploadStream.on('finish', () => {
                resolve({
                    success: true,
                    filename: filename,
                    fileId: uploadStream.id,
                    url: `/api/upload/image/${filename}`,
                    size: buffer.length,
                    contentType: contentType
                });
            });

            uploadStream.on('error', (error) => {
                reject(error);
            });

        } catch (error) {
            reject(error);
        }
    });
};

// Helper function for AI sentiment analysis - MOVED OUTSIDE CLASS
const analyzeContentSentiment = (content) => {
    const positiveWords = ['love', 'happy', 'great', 'amazing', 'wonderful', 'excellent', 'fantastic', 'awesome', 'good', 'nice'];
    const negativeWords = ['hate', 'sad', 'terrible', 'awful', 'horrible', 'bad', 'worst', 'angry', 'depressed', 'anxious'];

    const lowerContent = content.toLowerCase();
    let positiveCount = 0;
    let negativeCount = 0;

    positiveWords.forEach(word => {
        if (lowerContent.includes(word)) positiveCount++;
    });

    negativeWords.forEach(word => {
        if (lowerContent.includes(word)) negativeCount++;
    });

    const totalWords = positiveCount + negativeCount;
    if (totalWords === 0) return 50; // Neutral

    return Math.round((positiveCount / totalWords) * 100);
};

class PostController {
    // Create a new post with AI toxicity analysis
    async createPost(req, res) {
        try {
            console.log('📝 Creating post with AI analysis...');
            console.log('Request body:', req.body);
            console.log('User ID from auth:', req.userId);

            const { content, imageBase64 } = req.body;

            if (!content || content.trim() === '') {
                return res.status(400).json({
                    success: false,
                    message: 'Content is required'
                });
            }

            // Get user details
            const user = await User.findById(req.userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // NEW: Analyze content toxicity using AI service
            let aiAnalysisResult;
            try {
                console.log('🤖 Analyzing content toxicity...');
                aiAnalysisResult = await aiService.analyzeToxicity(content, null);
                console.log('✅ AI Analysis result:', aiAnalysisResult);
            } catch (aiError) {
                console.error('⚠️ AI analysis failed, using defaults:', aiError.message);
                // Continue with default values if AI service is down
                aiAnalysisResult = {
                    toxicityScore: 0,
                    isToxic: false,
                    label: 'not offensive',
                    confidence: 0,
                    rawScores: {}
                };
            }

            // Handle image upload if provided
            let imageUrl = null;
            let imageFileData = null;

            if (imageBase64) {
                try {
                    console.log('📸 Uploading image to GridFS...');
                    const uploadResult = await uploadBase64ToGridFS(imageBase64, req.userId);
                    imageUrl = `/api/upload/image/${uploadResult.fileId}`;
                    imageFileData = {
                        filename: uploadResult.filename,
                        gridfsId: uploadResult.fileId,
                        uploadDate: new Date(),
                        contentType: 'image/jpeg'
                    };
                    console.log('✅ Image uploaded:', imageUrl);
                } catch (uploadError) {
                    console.error('❌ Image upload failed:', uploadError);
                    return res.status(500).json({
                        success: false,
                        message: 'Failed to upload image',
                        error: uploadError.message
                    });
                }
            }

            // Perform basic sentiment analysis
            const sentimentScore = analyzeContentSentiment(content);

            // Determine emotion based on toxicity and sentiment
            let autoEmotion = 'neutral';
            if (aiAnalysisResult.isToxic) {
                if (aiAnalysisResult.toxicityScore > 0.8) {
                    autoEmotion = 'angry';
                } else {
                    autoEmotion = 'frustrated';
                }
            } else {
                if (sentimentScore > 70) {
                    autoEmotion = 'happy';
                } else if (sentimentScore < 30) {
                    autoEmotion = 'sad';
                } else {
                    autoEmotion = 'neutral';
                }
            }

            // Auto-calculate intensity based on toxicity score
            const autoIntensity = Math.ceil(aiAnalysisResult.toxicityScore * 10) || 5;

            // Create the post with AI analysis
            const newPost = new Post({
                userId: req.userId,
                username: user.username,
                content: content.trim(),
                mediaUrls: imageUrl ? [imageUrl] : [],
                imageFiles: imageFileData ? [imageFileData] : [],
                userFeeling: {
                    emotion: autoEmotion,
                    intensity: autoIntensity,
                    tags: [],
                    confidence: sentimentScore
                },
                aiAnalysis: {
                    toxicityScore: aiAnalysisResult.toxicityScore,
                    toxicityLabel: aiAnalysisResult.label,
                    toxicityConfidence: aiAnalysisResult.confidence,
                    rawScores: aiAnalysisResult.rawScores,
                    flaggedContent: aiAnalysisResult.isToxic,
                    sentimentScore: sentimentScore,
                    lastAnalyzed: Date.now()
                },
                moderationStatus: {
                    status: aiAnalysisResult.isToxic && aiAnalysisResult.toxicityScore > 0.7 
                        ? 'under_review' 
                        : 'approved',
                    moderatedBy: 'ai_system',
                    moderatedAt: Date.now(),
                    flags: aiAnalysisResult.isToxic ? ['toxic'] : []
                }
            });

            await newPost.save();
            console.log('✅ Post created successfully with toxicity score:', aiAnalysisResult.toxicityScore);

            // Update user behavior analytics
            await user.updateBehaviorAnalytics('post', 1);

            // Populate user details for response
            await newPost.populate('userId', 'username');

            res.status(201).json({
                success: true,
                message: 'Post created successfully',
                post: newPost
            });

        } catch (error) {
            console.error('❌ Create post error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to create post',
                error: error.message
            });
        }
    }

    // Get all posts
    async getAllPosts(req, res) {
        try {
            console.log('📋 Fetching posts with personalized filtering...');
            const { page = 1, limit = 10 } = req.query;
            const skip = (page - 1) * limit;

            // Get user's toxicity profile
            const user = await User.findById(req.userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Get filter criteria based on user's adjustment level
            const filterCriteria = user.getFeedFilterCriteria();
            console.log(`🎯 User adjustment level: ${user.toxicityProfile.adjustmentLevel}, Max toxicity: ${filterCriteria.maxToxicity}`);

            // Build query with toxicity filtering
            const query = {
                isActive: true,
                'aiAnalysis.toxicityScore': { $lte: filterCriteria.maxToxicity }
            };

            // If user has high adjustment level, boost positive content
            let sortCriteria = { createdAt: -1 }; // Default: newest first
            
            if (user.toxicityProfile.adjustmentLevel >= 4) {
                // Boost positive content by sorting by toxicity (ascending) then by date
                sortCriteria = { 
                    'aiAnalysis.toxicityScore': 1,  // Lower toxicity first
                    createdAt: -1 
                };
                console.log('📈 Boosting positive content for user');
            }

            const posts = await Post.find(query)
                .sort(sortCriteria)
                .limit(parseInt(limit))
                .skip(skip)
                .populate('userId', 'username')
                .lean();

            const total = await Post.countDocuments(query);

            // Format posts for response
            const formattedPosts = posts.map(post => ({
                ...post,
                engagement: {
                    ...post.engagement,
                    isLikedByUser: post.engagement.likedBy?.some(
                        id => id.toString() === req.userId.toString()
                    ) || false
                }
            }));

            console.log(`✅ Fetched ${formattedPosts.length} posts (filtered by toxicity <= ${filterCriteria.maxToxicity})`);

            res.json({
                success: true,
                posts: formattedPosts,
                pagination: {
                    currentPage: parseInt(page),
                    totalPages: Math.ceil(total / limit),
                    totalPosts: total,
                    hasMore: skip + formattedPosts.length < total
                },
                filterInfo: {
                    adjustmentLevel: user.toxicityProfile.adjustmentLevel,
                    maxToxicity: filterCriteria.maxToxicity,
                    userToxicityScore: user.toxicityProfile.currentScore
                }
            });

        } catch (error) {
            console.error('❌ Get all posts error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch posts',
                error: error.message
            });
        }
    }

    // Update getPostById to track last viewed
    async getPostById(req, res) {
        try {
            const { id } = req.params;

            if (!mongoose.Types.ObjectId.isValid(id)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID'
                });
            }

            const post = await Post.findById(id)
                .populate('userId', 'username');

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            // Increment view count
            post.engagement.views += 1;
            await post.save();

            // NEW: Track view interaction and update user toxicity
            const user = await User.findById(req.userId);
            if (user) {
                // Calculate weight based on content toxicity
                const weight = post.aiAnalysis.isToxic
                    ? aiService.calculateToxicityWeight(post.aiAnalysis.toxicityScore)
                    : aiService.calculatePositiveWeight(post.aiAnalysis.toxicityScore);

                // Update user toxicity score
                await user.updateToxicityScore(weight);

                // Record the interaction
                await UserInteraction.recordInteraction({
                    userId: req.userId,
                    contentType: 'post',
                    contentId: post._id,
                    interactionType: 'view',
                    contentToxicityScore: post.aiAnalysis.toxicityScore,
                    contentToxicityLabel: post.aiAnalysis.toxicityLabel,
                    toxicityWeight: weight,
                    userToxicityScoreAfter: user.toxicityProfile.currentScore,
                    contentPreview: post.content,
                    contentAuthor: post.username
                });

                console.log(`📊 View tracked: User toxicity ${weight > 0 ? 'increased' : 'decreased'} by ${Math.abs(weight)}`);
            }

            // Get comments for the post
            const comments = await Comment.find({ postId: id, isActive: true })
                .populate('userId', 'username')
                .sort({ createdAt: -1 });

            res.json({
                success: true,
                post: {
                    ...post.toObject(),
                    engagement: {
                        ...post.engagement,
                        isLikedByUser: post.engagement.likedBy?.some(
                            userId => userId.toString() === req.userId.toString()
                        ) || false
                    }
                },
                comments
            });

        } catch (error) {
            console.error('❌ Get post by ID error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch post',
                error: error.message
            });
        }
    }

    // Update post
    async updatePost(req, res) {
        try {
            const { content } = req.body;
            const postId = req.params.id;
            const userId = req.user.userId;

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({ error: 'Post not found' });
            }

            // Check if user owns the post
            if (post.userId.toString() !== userId && userId !== 'dev_user_123') {
                return res.status(403).json({ error: 'Not authorized to edit this post' });
            }

            const updatedPost = await Post.findByIdAndUpdate(
                postId,
                { content: content.trim() },
                { new: true }
            ).populate('userId', 'username');

            res.json({ success: true, post: updatedPost });
        } catch (error) {
            console.error('Update post error:', error);
            res.status(500).json({ error: 'Failed to update post' });
        }
    }

    // Delete post
    async deletePost(req, res) {
        try {
            const postId = req.params.id;
            const userId = req.user.userId;

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({ error: 'Post not found' });
            }

            // Check if user owns the post
            if (post.userId.toString() !== userId && userId !== 'dev_user_123') {
                return res.status(403).json({ error: 'Not authorized to delete this post' });
            }

            // Delete associated images from GridFS
            if (post.imageFiles && post.imageFiles.length > 0) {
                const bucket = getBucket();
                if (bucket) {
                    for (const imageFile of post.imageFiles) {
                        try {
                            await bucket.delete(imageFile.gridfsId);
                            console.log(`🗑️ Deleted image: ${imageFile.filename}`);
                        } catch (deleteError) {
                            console.error(`❌ Failed to delete image ${imageFile.filename}:`, deleteError.message);
                        }
                    }
                }
            }

            await Post.findByIdAndDelete(postId);
            res.json({ success: true, message: 'Post deleted successfully' });
        } catch (error) {
            console.error('Delete post error:', error);
            res.status(500).json({ error: 'Failed to delete post' });
        }
    }

    async getPostLikeStatus(req, res) {
        try {
            const postId = req.params.id;
            const userId = req.user.userId;

            // Handle development user ObjectId
            let validUserId = userId;
            if (userId === 'dev_user_123') {
                validUserId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
            } else if (!mongoose.Types.ObjectId.isValid(userId)) {
                validUserId = new mongoose.Types.ObjectId();
            }

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({ error: 'Post not found' });
            }

            const hasLiked = post.engagement.likedBy.includes(validUserId);

            res.json({ 
                success: true, 
                liked: hasLiked,
                likesCount: post.engagement.likes,
                currentUserId: validUserId
            });
        } catch (error) {
            console.error('Get like status error:', error);
            res.status(500).json({ error: 'Failed to get like status' });
        }
    }

    // Like post
    async likePost(req, res) {
        try {
            const postId = req.params.id;
            const userId = req.userId; // From auth middleware

            if (!mongoose.Types.ObjectId.isValid(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID'
                });
            }

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            const hasLiked = post.engagement.likedBy.some(
                id => id.toString() === userId.toString()
            );

            let updateOperation;
            let message;
            let liked;
            let interactionType;

            if (hasLiked) {
                // Unlike the post
                updateOperation = {
                    $pull: { 'engagement.likedBy': userId },
                    $inc: { 'engagement.likes': -1 },
                    $set: { lastViewed: new Date() }
                };
                message = 'Post unliked';
                liked = false;
                interactionType = 'unlike';
            } else {
                // Like the post
                updateOperation = {
                    $addToSet: { 'engagement.likedBy': userId },
                    $inc: { 'engagement.likes': 1 },
                    $set: { lastViewed: new Date() }
                };
                message = 'Post liked';
                liked = true;
                interactionType = 'like';
            }

            const updatedPost = await Post.findByIdAndUpdate(
                postId,
                updateOperation,
                { new: true }
            ).populate('userId', 'username');

            // NEW: Track like interaction and update user toxicity (only for likes, not unlikes)
            if (liked) {
                const user = await User.findById(userId);
                if (user) {
                    // Calculate weight based on content toxicity
                    const weight = post.aiAnalysis.toxicityScore > 0.51
                        ? aiService.calculateToxicityWeight(post.aiAnalysis.toxicityScore)
                        : aiService.calculatePositiveWeight(post.aiAnalysis.toxicityScore);

                    // Update user toxicity score
                    await user.updateToxicityScore(weight);

                    // Record the interaction
                    await UserInteraction.recordInteraction({
                        userId: userId,
                        contentType: 'post',
                        contentId: post._id,
                        interactionType: 'like',
                        contentToxicityScore: post.aiAnalysis.toxicityScore,
                        contentToxicityLabel: post.aiAnalysis.toxicityLabel,
                        toxicityWeight: weight,
                        userToxicityScoreAfter: user.toxicityProfile.currentScore,
                        contentPreview: post.content,
                        contentAuthor: post.username
                    });

                    console.log(`👍 Like tracked: User toxicity ${weight > 0 ? 'increased' : 'decreased'} by ${Math.abs(weight)}`);
                }

                // Update user behavior analytics
                await user.updateBehaviorAnalytics('like', 1);
            }

            res.json({ 
                success: true, 
                message,
                liked,
                likesCount: updatedPost.engagement.likes
            });
        } catch (error) {
            console.error('❌ Like/unlike post error:', error);
            res.status(500).json({ 
                success: false,
                message: 'Failed to like/unlike post',
                error: error.message 
            });
        }
    }

    // Share post
    async sharePost(req, res) {
        try {
            const postId = req.params.id;
            const userId = req.userId;

            if (!mongoose.Types.ObjectId.isValid(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID'
                });
            }

            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            // Update share count
            const updatedPost = await Post.findByIdAndUpdate(
                postId,
                {
                    $inc: { 'engagement.shares': 1 },
                    $set: { lastViewed: new Date() }
                },
                { new: true }
            );

            // NEW: Track share interaction and update user toxicity
            const user = await User.findById(userId);
            if (user) {
                // Shares have double the weight impact (more engagement than just viewing)
                const baseWeight = post.aiAnalysis.toxicityScore > 0.51
                    ? aiService.calculateToxicityWeight(post.aiAnalysis.toxicityScore)
                    : aiService.calculatePositiveWeight(post.aiAnalysis.toxicityScore);
                
                const weight = baseWeight * 2; // Double impact for shares

                // Update user toxicity score
                await user.updateToxicityScore(weight);

                // Record the interaction
                await UserInteraction.recordInteraction({
                    userId: userId,
                    contentType: 'post',
                    contentId: post._id,
                    interactionType: 'share',
                    contentToxicityScore: post.aiAnalysis.toxicityScore,
                    contentToxicityLabel: post.aiAnalysis.toxicityLabel,
                    toxicityWeight: weight,
                    userToxicityScoreAfter: user.toxicityProfile.currentScore,
                    contentPreview: post.content,
                    contentAuthor: post.username
                });

                console.log(`🔄 Share tracked: User toxicity ${weight > 0 ? 'increased' : 'decreased'} by ${Math.abs(weight)}`);
            }

            res.json({ 
                success: true, 
                message: 'Post shared successfully',
                sharesCount: updatedPost.engagement.shares
            });
        } catch (error) {
            console.error('❌ Share post error:', error);
            res.status(500).json({ 
                success: false,
                message: 'Failed to share post',
                error: error.message 
            });
        }
    }

    async getPostForView(req, res) {
        try {
            const post = await Post.findById(req.params.id)
                .populate('userId', 'username');
            
            if (!post) {
                return res.status(404).json({ error: 'Post not found' });
            }

            // Increment view count
            await Post.findByIdAndUpdate(req.params.id, {
                $inc: { 'engagement.views': 1 },
                $set: { lastViewed: new Date() }
            });

            res.json({ success: true, post });
        } catch (error) {
            console.error('Get post for view error:', error);
            res.status(500).json({ error: 'Failed to get post' });
        }
    }

    // Get post comments
    async getPostComments(req, res) {
        try {
            const postId = req.params.id;

            if (!mongoose.Types.ObjectId.isValid(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID'
                });
            }

            const comments = await Comment.find({ 
                postId,
                isActive: true 
            })
                .sort({ createdAt: -1 })
                .populate('userId', 'username')
                .lean();

            res.json({ 
                success: true, 
                comments,
                count: comments.length
            });
        } catch (error) {
            console.error('❌ Get comments error:', error);
            res.status(500).json({ 
                success: false,
                message: 'Failed to get comments',
                error: error.message 
            });
        }
    }

    // Add comment to post
    async addComment(req, res) {
        try {
            const postId = req.params.id;
            const { content } = req.body;
            const userId = req.userId;

            if (!content || content.trim().length === 0) {
                return res.status(400).json({ 
                    success: false,
                    message: 'Comment content is required' 
                });
            }

            if (!mongoose.Types.ObjectId.isValid(postId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid post ID'
                });
            }

            // Get user details
            const user = await User.findById(userId);
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Get the post
            const post = await Post.findById(postId);
            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: 'Post not found'
                });
            }

            // NEW: Analyze comment toxicity using AI service
            let commentAnalysisResult;
            try {
                console.log('🤖 Analyzing comment toxicity...');
                commentAnalysisResult = await aiService.analyzeToxicity(content.trim(), null);
                console.log('✅ Comment AI Analysis result:', commentAnalysisResult);
            } catch (aiError) {
                console.error('⚠️ Comment AI analysis failed, using defaults:', aiError.message);
                commentAnalysisResult = {
                    toxicityScore: 0,
                    isToxic: false,
                    label: 'not offensive',
                    confidence: 0,
                    rawScores: {}
                };
            }

            // Create the comment with AI analysis
            const comment = new Comment({
                postId,
                userId: userId,
                username: user.username,
                content: content.trim(),
                aiAnalysis: {
                    toxicityScore: commentAnalysisResult.toxicityScore,
                    toxicityLabel: commentAnalysisResult.label,
                    toxicityConfidence: commentAnalysisResult.confidence,
                    rawScores: commentAnalysisResult.rawScores,
                    flaggedContent: commentAnalysisResult.isToxic,
                    lastAnalyzed: Date.now()
                },
                moderationStatus: {
                    status: commentAnalysisResult.isToxic && commentAnalysisResult.toxicityScore > 0.7
                        ? 'under_review'
                        : 'approved',
                    moderatedBy: 'ai_system',
                    moderatedAt: Date.now()
                }
            });

            await comment.save();
            console.log('✅ Comment created with toxicity score:', commentAnalysisResult.toxicityScore);

            // Update post comment count and last viewed
            await Post.findByIdAndUpdate(postId, {
                $inc: { 'engagement.comments': 1 },
                $set: { lastViewed: new Date() }
            });

            // NEW: Track TWO interactions:
            // 1. Interaction with the POST (commenting on it)
            const postWeight = post.aiAnalysis.toxicityScore > 0.51
                ? aiService.calculateToxicityWeight(post.aiAnalysis.toxicityScore)
                : aiService.calculatePositiveWeight(post.aiAnalysis.toxicityScore);

            await user.updateToxicityScore(postWeight);

            await UserInteraction.recordInteraction({
                userId: userId,
                contentType: 'post',
                contentId: post._id,
                interactionType: 'comment',
                contentToxicityScore: post.aiAnalysis.toxicityScore,
                contentToxicityLabel: post.aiAnalysis.toxicityLabel,
                toxicityWeight: postWeight,
                userToxicityScoreAfter: user.toxicityProfile.currentScore,
                contentPreview: post.content,
                contentAuthor: post.username
            });

            console.log(`💬 Comment on post tracked: User toxicity ${postWeight > 0 ? 'increased' : 'decreased'} by ${Math.abs(postWeight)}`);

            // Update user behavior analytics
            await user.updateBehaviorAnalytics('comment', 1);

            // Populate user details for response
            await comment.populate('userId', 'username');

            res.status(201).json({ 
                success: true, 
                message: 'Comment added successfully',
                comment 
            });
        } catch (error) {
            console.error('❌ Add comment error:', error);
            res.status(500).json({ 
                success: false,
                message: 'Failed to add comment',
                error: error.message 
            });
        }
    }

    // Add cleanup method for unused images
    async cleanupUnusedImages() {
        try {
            const sixMonthsAgo = new Date();
            sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

            console.log('🧹 Starting cleanup of unused images older than:', sixMonthsAgo);

            // Find posts with 0 views that haven't been viewed in 6 months
            const deadPosts = await Post.find({
                'engagement.views': 0,
                lastViewed: { $lt: sixMonthsAgo },
                imageFiles: { $exists: true, $not: { $size: 0 } }
            });

            console.log(`🧹 Found ${deadPosts.length} dead posts with images`);

            let deletedCount = 0;
            const bucket = getBucket();

            if (bucket) {
                for (const post of deadPosts) {
                    for (const imageFile of post.imageFiles) {
                        try {
                            await bucket.delete(imageFile.gridfsId);
                            deletedCount++;
                            console.log(`🗑️ Deleted image: ${imageFile.filename}`);
                        } catch (deleteError) {
                            console.error(`❌ Failed to delete image ${imageFile.filename}:`, deleteError.message);
                        }
                    }

                    // Clear imageFiles array and mediaUrls for this post
                    await Post.findByIdAndUpdate(post._id, {
                        $set: { 
                            imageFiles: [], 
                            mediaUrls: [] 
                        }
                    });
                }
            }

            console.log(`✅ Cleanup completed. Deleted ${deletedCount} unused images`);
            return { deletedCount, postsAffected: deadPosts.length };

        } catch (error) {
            console.error('❌ Image cleanup error:', error);
            throw error;
        }
    }
}

module.exports = new PostController();