const { fetchJobs } = require('./collectors/jobs');
const { generateJobDigest } = require('./generators/jobDigestGenerator');
const { generateCareerTip } = require('./generators/careerTipsGenerator');
const { generateTikTokScript } = require('./generators/tiktokScriptGenerator');
const { publishToFacebook } = require('./publishers/facebook');
const { queueTikTokContent } = require('./publishers/tiktok');

// Posting Rules limits per run / day (Focused strictly on Job Digest & Career/Interview Tips)
const LIMITS = {
    'Career Tips': 1   // Max career tips per run
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runWorkflow() {
    console.log('========================================');
    console.log('🔍 CONTENT GENERATION & PUBLISHING TEST');
    console.log(`⏰ Timestamp: ${new Date().toISOString()}`);
    console.log('========================================');

    // 1. Collect Unexpired Jobs & Career Tips
    console.log('\n📥 Collecting unexpired jobs and career tips...');
    const jobs = await fetchJobs();
    const careerTipItem = await generateCareerTip();

    console.log(`- Collected ${jobs.length} unexpired unique jobs`);
    console.log(`- Generated 1 professional career/interview tip`);

    // 2. Publish Career/Interview Tips FIRST (so Job Digest ends up on top)
    const queue = [
        careerTipWrapper(careerTipItem)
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
            caption: item.caption
        };
        generatedCount++;

        console.log(`\n--- [GENERATED CAPTION PREVIEW] ---`);
        console.log(generated.caption);
        console.log(`------------------------------------`);

        // Publish to Facebook
        const fbResult = await publishToFacebook(item, generated);

        // Generate & Queue TikTok Content
        const tiktokScript = generateTikTokScript(item);
        const tiktokResult = await queueTikTokContent(item, tiktokScript);

        if (fbResult.success && !fbResult.skipped) {
            categoryCounts[category]++;
            publishedCount++;
        }

        if (tiktokResult.success) {
            tiktokQueuedCount++;
        }

        await sleep(1000);
    }

    // 3. Generate and Publish Opportunities Digest LAST (all parts in digest.posts)
    console.log('\n📌 Generating Opportunities Digest (Ghana & International)...');
    try {
        const digest = await generateJobDigest(jobs);
        const digestPosts = Array.isArray(digest.posts) && digest.posts.length > 0
            ? digest.posts
            : [{
                partNumber: 1,
                totalParts: 1,
                contentHash: `digest-ed-${digest.editionNumber}-part-1-of-1`,
                title: `Active Job Openings: Edition ${digest.editionNumber}`,
                category: 'job_digest',
                digestText: digest.digestText || ''
            }];

        console.log(
            `- Digest compiled: ${digest.localCount} Local (Ghana) jobs, ${digest.internationalCount} International jobs, ${digestPosts.length} part(s).`
        );

        // Reverse order so Part 1 finishes last and sits highest on Facebook's feed
        const orderedPosts = [...digestPosts].reverse();

        for (const post of orderedPosts) {
            const digestItem = {
                title: post.title,
                category: post.category || 'job_digest',
                contentHash: post.contentHash,
                digestText: post.digestText
            };
            const digestGenerated = {
                caption: post.digestText
            };

            console.log(`📤 Publishing digest part ${post.partNumber}/${post.totalParts} (${post.contentHash})...`);
            const digestResult = await publishToFacebook(digestItem, digestGenerated);

            if (digestResult.success && !digestResult.skipped) {
                publishedCount++;
            }

            await sleep(2500);
        }
    } catch (digestError) {
        console.error('Error generating or publishing job digest:', digestError.message);
    }

    console.log('\n========================================');
    console.log('✅ Workflow Completed Successfully!');
    console.log(`📊 Summary: Generated ${generatedCount} items | Published ${publishedCount} to Facebook | Queued ${tiktokQueuedCount} for TikTok.`);
    console.log('========================================');
}

function careerTipWrapper(tip) {
    return {
        ...tip,
        category: 'Career Tips'
    };
}

runWorkflow().catch(error => {
    console.error('❌ Critical workflow error:', error);
    process.exit(1);
});
