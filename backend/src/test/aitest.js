const aiService = require('../services/aiService');

async function testAIService() {
    console.log('🧪 Starting AI Service Tests...\n');

    try {
        // Test 1: Health Check
        console.log('📋 Test 1: Health Check');
        const isHealthy = await aiService.checkHealth();
        console.log(`Health Status: ${isHealthy ? '✅ Healthy' : '❌ Unhealthy'}\n`);

        if (!isHealthy) {
            console.error('❌ AI service is not running. Please start it first!');
            console.log('Run: python ai/hate_speech_service.py\n');
            return;
        }

        // Test 2: Analyze Positive Content
        console.log('📋 Test 2: Analyze Positive Content');
        const positiveResult = await aiService.analyzeToxicity(
            'I love this community! Everyone is so helpful and kind.',
            'test_positive_1'
        );
        console.log('Result:', JSON.stringify(positiveResult, null, 2));
        console.log(`Weight: ${aiService.calculatePositiveWeight(positiveResult.toxicityScore)}\n`);

        // Test 3: Analyze Toxic Content
        console.log('📋 Test 3: Analyze Toxic Content');
        const toxicResult = await aiService.analyzeToxicity(
            'madarchod',
            'test_toxic_1'
        );
        console.log('Result:', JSON.stringify(toxicResult, null, 2));
        console.log(`Weight: ${aiService.calculateToxicityWeight(toxicResult.toxicityScore)}\n`);

        // Test 4: Analyze Moderately Toxic Content
        console.log('📋 Test 4: Analyze Moderately Toxic Content');
        const moderateResult = await aiService.analyzeToxicity(
            'You are stupid',
            'test_moderate_1'
        );
        console.log('Result:', JSON.stringify(moderateResult, null, 2));
        console.log(`Weight: ${aiService.calculateToxicityWeight(moderateResult.toxicityScore)}\n`);

        // Test 5: Batch Analysis
        console.log('📋 Test 5: Batch Analysis');
        const batchTexts = [
            { text: 'Great post! Thanks for sharing.', id: 'batch_1' },
            { text: 'You idiot!', id: 'batch_2' },
            { text: 'I disagree with this opinion.', id: 'batch_3' },
            { text: 'fuck you', id: 'batch_4' },
            { text: 'This is amazing content!', id: 'batch_5' }
        ];
        
        const batchResult = await aiService.analyzeToxicityBatch(batchTexts);
        console.log(`Processed ${batchResult.count} texts:`);
        batchResult.results.forEach(result => {
            const weight = result.isToxic 
                ? aiService.calculateToxicityWeight(result.toxicityScore)
                : aiService.calculatePositiveWeight(result.toxicityScore);
            console.log(`  - ${result.textId}: ${result.label} (score: ${result.toxicityScore}, weight: ${weight})`);
        });
        console.log();

        // Test 6: Weight Calculation Examples
        console.log('📋 Test 6: Weight Calculation Examples');
        const testScores = [0.20, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95];
        testScores.forEach(score => {
            const weight = score > 0.51 
                ? aiService.calculateToxicityWeight(score)
                : aiService.calculatePositiveWeight(score);
            console.log(`  Score ${score}: weight = ${weight}`);
        });

        console.log('\n✅ All tests completed successfully!');

    } catch (error) {
        console.error('\n❌ Test failed:', error.message);
        console.error('Error details:', error);
    }
}

// Run the tests
testAIService();