const fs = require('fs');
const path = require('path');

const ALL_JOBS_PATH = path.join(__dirname, '../storage/all_jobs.json');
const DIGEST_STATE_PATH = path.join(__dirname, '../storage/digest_state.json');

function ensureStorage() {
    const dir = path.dirname(ALL_JOBS_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(ALL_JOBS_PATH)) {
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(DIGEST_STATE_PATH)) {
        fs.writeFileSync(DIGEST_STATE_PATH, JSON.stringify({ edition: 0 }, null, 2));
    }
}

function getNextEditionNumber() {
    ensureStorage();
    try {
        const state = JSON.parse(fs.readFileSync(DIGEST_STATE_PATH, 'utf8'));
        const nextEdition = (state.edition || 0) + 1;
        state.edition = nextEdition;
        fs.writeFileSync(DIGEST_STATE_PATH, JSON.stringify(state, null, 2));
        return nextEdition;
    } catch (error) {
        console.error('Error updating digest edition state:', error.message);
        return 1;
    }
}

function updateCumulativeJobs(newJobs) {
    ensureStorage();
    try {
        const existingJobs = JSON.parse(fs.readFileSync(ALL_JOBS_PATH, 'utf8'));
        const jobMap = new Map();

        // Load existing unexpired jobs into map by contentHash
        existingJobs.forEach(job => jobMap.set(job.contentHash, job));

        // Merge new jobs (no deletion of old unexpired jobs)
        newJobs.forEach(job => {
            if (!jobMap.has(job.contentHash)) {
                jobMap.set(job.contentHash, {
                    ...job,
                    addedAt: new Date().toISOString()
                });
            }
        });

        const cumulativeJobs = Array.from(jobMap.values());
        fs.writeFileSync(ALL_JOBS_PATH, JSON.stringify(cumulativeJobs, null, 2));
        return cumulativeJobs;
    } catch (error) {
        console.error('Error updating cumulative jobs storage:', error.message);
        return newJobs;
    }
}

async function generateJobDigest(currentFetchedJobs) {
    ensureStorage();
    const editionNumber = getNextEditionNumber();
    const allActiveJobs = updateCumulativeJobs(currentFetchedJobs);

    // Categorize into Local (Ghana) and International / Global Remote
    const localJobs = allActiveJobs.filter(j => /ghana|accra|kumasi|takoradi|tamale/i.test(j.location || '') || /ghana/i.test(j.title));
    const internationalJobs = allActiveJobs.filter(j => !/ghana|accra|kumasi|takoradi|tamale/i.test(j.location || '') && !/ghana/i.test(j.title));

    let digestText = `📌 PINNED OPPORTUNITIES DIGEST: EDITION #${editionNumber} (VERIFIED UNEXPIRED JOBS)\n\n`;
    digestText += `Welcome to Digest Edition #${editionNumber}! This cumulative list tracks all active, unexpired career opportunities from trusted sources, categorized for Local (Ghana) and International professionals:\n\n`;

    digestText += `🇬🇭 LOCAL OPPORTUNITIES (GHANA)\n`;
    if (localJobs.length > 0) {
        localJobs.forEach((job, index) => {
            digestText += `#${index + 1}. ${job.title} at ${job.company}\n   📍 Location: ${job.location}\n   🔗 Apply: ${job.link}\n\n`;
        });
    } else {
        digestText += `• New local Ghana listings updating shortly. Stay tuned!\n\n`;
    }

    digestText += `🌍 INTERNATIONAL & GLOBAL REMOTE OPPORTUNITIES\n`;
    if (internationalJobs.length > 0) {
        internationalJobs.forEach((job, index) => {
            digestText += `#${index + 1}. ${job.title} at ${job.company}\n   📍 Location: ${job.location}\n   🔗 Apply: ${job.link}\n\n`;
        });
    } else {
        digestText += `• New international remote listings updating shortly. Stay tuned!\n\n`;
    }

    digestText += `⚠️ Safety Reminder: While we curate opportunities from trusted sources, please exercise caution. Never pay any money or fees to apply or secure employment.\n\n`;
    digestText += `#DailyOpportunityHub #CareerGrowth #RemoteJobs #GhanaJobs #JobSearch #Edition${editionNumber}`;

    return {
        editionNumber,
        digestText,
        localCount: localJobs.length,
        internationalCount: internationalJobs.length,
        totalActiveJobs: allActiveJobs.length
    };
}

module.exports = { generateJobDigest };
