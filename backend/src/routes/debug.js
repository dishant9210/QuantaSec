const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Temporary debug endpoint - REMOVE IN PRODUCTION
router.post('/decode-token', async (req, res) => {
    try {
        const { token } = req.body;
        
        if (!token) {
            return res.status(400).json({ error: 'Token required' });
        }

        // Try multiple secrets
        const secrets = [
            process.env.JWT_SECRET,
            'quantum-safe-secret-key-2024',
            'quantum-safe-secret',
            'your-secret-key'
        ].filter(Boolean);

        let decoded = null;
        let usedSecret = null;

        for (const secret of secrets) {
            try {
                decoded = jwt.verify(token, secret);
                usedSecret = secret;
                break;
            } catch (e) {
                continue;
            }
        }

        if (!decoded) {
            // Decode without verification to see payload
            const parts = token.split('.');
            const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
            
            return res.json({
                success: false,
                message: 'Could not verify with any known secret',
                unverifiedPayload: payload,
                triedSecrets: secrets.length
            });
        }

        // Check if user exists
        const userExists = await User.findById(decoded.userId);

        res.json({
            success: true,
            decoded,
            usedSecret: usedSecret.substring(0, 10) + '...',
            userExists: !!userExists,
            userId: decoded.userId,
            username: decoded.username
        });

    } catch (error) {
        res.status(500).json({
            error: error.message
        });
    }
});

module.exports = router;