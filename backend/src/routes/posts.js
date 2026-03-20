const express = require('express');
const router = express.Router();
const PostController = require('../controllers/posts');
const authMiddleware = require('../middleware/auth');

console.log('📝 Setting up post routes...');

// Apply auth middleware to all post routes
router.use(authMiddleware);

// Post routes
// ...existing code...
// Post routes
router.post('/', PostController.createPost);  // Make sure this exists
router.get('/', PostController.getAllPosts);
router.get('/:id', PostController.getPostById);
router.put('/:id', PostController.updatePost);
router.delete('/:id', PostController.deletePost);
router.get('/:id/like-status', PostController.getPostLikeStatus);
router.post('/:id/like', PostController.likePost);
router.post('/:id/share', PostController.sharePost);
router.get('/:id/view', PostController.getPostForView);
router.get('/:id/comments', PostController.getPostComments);
router.post('/:id/comments', PostController.addComment);


console.log('✅ Post routes configured with auth middleware');

module.exports = router;