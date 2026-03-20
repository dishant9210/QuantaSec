const jwt = require('jsonwebtoken');
const User = require('../models/User');
const mongoose = require('mongoose');

const authMiddleware = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        
        console.log('🔐 Auth middleware - Authorization header:', authHeader ? 'Present' : 'Missing');
        
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            console.log('❌ No valid authorization header');
            return res.status(401).json({
                success: false,
                message: 'No token provided'
            });
        }

        const token = authHeader.substring(7);
        console.log('🔍 Extracted token:', token.substring(0, 20) + '...');

        // Check if JWT_SECRET is defined
        const jwtSecret = process.env.JWT_SECRET;
        if (!jwtSecret) {
            console.error('❌ CRITICAL: JWT_SECRET is not defined in environment variables!');
            return res.status(500).json({
                success: false,
                message: 'Server configuration error'
            });
        }

        console.log('🔑 Using JWT_SECRET:', jwtSecret.substring(0, 10) + '...');

        // Verify JWT token
        const decoded = jwt.verify(token, jwtSecret);
        console.log('✅ Token decoded successfully:', decoded);
        
        // Check if userId is valid
        if (!decoded.userId || !mongoose.Types.ObjectId.isValid(decoded.userId)) {
            console.log('❌ Invalid userId in token:', decoded.userId);
            return res.status(401).json({
                success: false,
                message: 'Invalid token'
            });
        }

        // Find user
        const user = await User.findById(decoded.userId);
        console.log('👤 User lookup result:', user ? `Found: ${user.username}` : 'Not found');
        
        if (!user) {
            console.log('❌ User not found in database for ID:', decoded.userId);
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        if (!user.isActive) {
            console.log('❌ User account is inactive:', decoded.userId);
            return res.status(403).json({
                success: false,
                message: 'User account is inactive'
            });
        }

        // Attach user ID to request
        req.userId = decoded.userId;
        req.user = user;
        
        console.log('✅ Auth successful - User ID set:', req.userId);
        next();
    } catch (error) {
        console.error('❌ Auth middleware error:', error.message);
        console.error('Error stack:', error.stack);
        
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({
                success: false,
                message: 'Invalid token',
                error: error.message
            });
        }
        
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                message: 'Token expired'
            });
        }
        
        return res.status(500).json({
            success: false,
            message: 'Authentication failed',
            error: error.message
        });
    }
};

module.exports = authMiddleware;