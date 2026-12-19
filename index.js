const { fetchJobs } = require('./collectors/jobs');
const { generateJobDigest } = require('./generators/jobDigestGenerator');
const { generateCareerTip } = require('./generators/careerTipsGenerator');
const { generateTikTokScript } = require('./generators/tiktokScriptGenerator');
const { publishToFacebook, processNewFollowers } = require('./publishers/facebook');
const { queueTikTokContent } = require('./publishers/tiktok');

// Posting Rules limits per run / day (Focused strictly on Career Tips & Pinned Job Digest)
const LIMITS = {
    'Career Tips': 1   // Max career tips per run
};

async function runWorkflow() {
    console.log('========================================');
    console.log('🔍 CONTENT GENERATION & PUBLISHING TEST');
    console.log(`⏰ Timestamp: ${new Date().toISOString()}`);
    console.log('========================================');

    // Step 1: Check for new followers (Executes if and only if new followers exist)
    console.log('\n👥 Checking for new Facebook followers...');
    try {
        const followerResult = await processNewFollowers();
        if (followerResult && followerResult.count > 0) {
            console.log(`- Successfully welcomed ${followerResult.count} new follower(s).`);
        } else {
            console.log('- Zero new followers detected. Skipping welcome DMs and welcome posts.');
        }
    } catch (followerError) {
        console.error('Error processing new followers:', followerError.message);
    }

    // Step 2: Collect Unexpired Jobs & Generate Career Tip
    console.log('\n📥 Collecting unexpired jobs and career tips...');
    const jobs = await fetchJobs();
    const careerTipItem = await generateCareerTip();

    console.log(`- Collected ${jobs.length} unexpired unique jobs`);
    console.log(`- Generated 1 professional career/interview tip`);

    // Step 3: Publish Career & Interview Tips first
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

        const fbResult = await publishToFacebook(item, generated);
        const tiktokScript = generateTikTokScript(item);
        const tiktokResult = await queueTikTokContent(item, tiktokScript);

        if (fbResult.success && !fbResult.skipped) {
            categoryCounts[category]++;
            publishedCount++;
        }

        if (tiktokResult.success) {
            tiktokQueuedCount++;
        }

        await new Promise(resolve => setTimeout(resolve, 1000));
    }

    // Step 4 (STRICTLY LAST): Generate and Publish/Pin Active Job Openings Digest LAST
    console.log('\n📌 Generating, Publishing, and Pinning Active Job Openings Digest (Strictly Last)...');
    try {
        const digest = await generateJobDigest(jobs);
        const digestItem = {
            title: "Active Job Openings: Edition " + digest.editionNumber,
            category: "Jobs",
            contentHash: "pinned-digest-edition-" + digest.editionNumber + "-" + Date.now(),
            link: "https://github.com/abangaisaac13/Social-Media-Manager"
        };
        const digestGenerated = {
            caption: digest.digestText,
            infographicUrl: null,
            imageBuffer: null
        };

        console.log(`- Digest Edition #${digest.editionNumber} compiled: ${digest.localCount} Local (Ghana) jobs, ${digest.internationalCount} International jobs.`);
        const digestFbResult = await publishToFacebook(digestItem, digestGenerated, true); // true = publish last and pin to top of page
        if (digestFbResult.success) {
            console.log(`[SUCCESS] Active Job Openings Digest Edition #${digest.editionNumber} successfully published and pinned to top!`);
            publishedCount++;
            generatedCount++;
        } else {
            console.error(`[ERROR] Failed to publish digest:`, digestFbResult.error);
        }
    } catch (digestError) {
        console.error('Error generating or publishing pinned job digest:', digestError.message);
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
