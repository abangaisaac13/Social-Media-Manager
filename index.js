const { fetchJobs } = require('./collectors/jobs');
const { generateJobDigest } = require('./generators/jobDigestGenerator');
const { generateCareerTip } = require('./generators/careerTipsGenerator');
const { generateTikTokScript } = require('./generators/tiktokScriptGenerator');
const { publishToFacebook, processNewFollowers } = require('./publishers/facebook');
const { queueTikTokContent } = require('./publishers/tiktok');

// Posting Rules limits per run / day (Focused strictly on Pinned Job Digest & Career/Interview Tips)
const LIMITS = {
    'Career Tips': 1   // Max career tips per run
};

async function runWorkflow() {
    console.log('========================================');
    console.log('🔍 CONTENT GENERATION & PUBLISHING TEST');
    console.log(`⏰ Timestamp: ${new Date().toISOString()}`);
    console.log('========================================');

    // 0. Process New Followers (Welcome DM & Public Welcome Post Mentioning Names)
    console.log('\n👥 Checking for new Facebook followers...');
    try {
        await processNewFollowers();
    } catch (followerError) {
        console.error('Error processing new followers:', followerError.message);
    }

    // 1. Collect Unexpired Jobs & Career Tips
    console.log('\n📥 Collecting unexpired jobs and career tips...');
    const jobs = await fetchJobs();
    const careerTipItem = await generateCareerTip();

    console.log(`- Collected ${jobs.length} unexpired unique jobs`);
    console.log(`- Generated 1 professional career/interview tip`);

    // 1.5 Generate and Pin Opportunities Digest (Categorized Local Ghana & International)
    console.log('\n📌 Generating Pinned Opportunities Digest (Ghana & International)...');
    try {
        const digest = await generateJobDigest(jobs);
        const digestItem = {
            title: "Pinned Opportunities Digest: Ghana & International Jobs",
            category: "Jobs",
            contentHash: "pinned-digest-" + new Date().toISOString().split('T')[0],
            link: "https://github.com/abangaisaac13/Social-Media-Manager"
        };
        const digestGenerated = {
            caption: digest.digestText,
            infographicUrl: null,
            imageBuffer: null
        };

        console.log(`- Digest compiled: ${digest.localCount} Local (Ghana) jobs, ${digest.internationalCount} International jobs.`);
        await publishToFacebook(digestItem, digestGenerated, true); // true = pin to top of page
    } catch (digestError) {
        console.error('Error generating or publishing pinned job digest:', digestError.message);
    }

    // Queue consists strictly of Career/Interview Tips (Individual job postings are excluded, as they live inside the Pinned Digest)
    const queue = [
        careerTripWrapper(careerTipItem)
    ];

    const categoryCounts = { 'Career Tips': 0 };
    let generatedCount = 0;
    let publishedCount = 0;
    let tiktokQueuedCount = 0;

    for (const item of queue) {
        const category = item.category;
        const maxLimit = LIMITS[category] || 1;

        if (categoryCounts[category] >= maxLimit) {
            continue;
        }

        console.log(`\n----------------------------------------`);
        console.log(`⚙️ Processing [${category}]: "${item.title}"`);
        console.log(`🔗 Link: ${item.link}`);

        const generated = {
            caption: item.caption,
            infographicUrl: null,
            imageBuffer: null
        };
        generatedCount++;

        console.log(`\n--- [GENERATED CAPTION PREVIEW] ---`);
        console.log(generated.caption);
        console.log(`------------------------------------`);

        // 3. Publish to Facebook
        const fbResult = await publishToFacebook(item, generated);

        // 4. Generate & Queue TikTok Content
        const tiktokScript = generateTikTokScript(item);
        const tiktokResult = await queueTikTokContent(item, tiktokScript);

        if (fbResult.success && !fbResult.skipped) {
            categoryCounts[category]++;
            publishedCount++;
        }

        if (tiktokResult.success) {
            tiktokQueuedCount++;
        }

        // Add small delay between items
        await new Promise(resolve => setTimeout(resolve, 1000));
    }

    console.log('\n========================================');
    console.log('✅ Workflow Completed Successfully!');
    console.log(`📊 Summary: Generated ${generatedCount} items | Published ${publishedCount} to Facebook | Queued ${tiktokQueuedCount} for TikTok.`);
    console.log('========================================');
}

function careerTripWrapper(tip) {
    return {
        ...tip,
        category: 'Career Tips'
    };
}

runWorkflow().catch(error => {
    console.error('❌ Critical workflow error:', error);
    process.exit(1);
});
