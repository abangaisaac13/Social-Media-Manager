/*
const fs = require('fs');
const path = require('path');

const STORAGE_PATH = path.join(__dirname, '../storage/published.json');
const FOLLOWERS_PATH = path.join(__dirname, '../storage/known_followers.json');

function ensureStorage() {
    const dir = path.dirname(STORAGE_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(STORAGE_PATH)) {
        fs.writeFileSync(STORAGE_PATH, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(FOLLOWERS_PATH)) {
        fs.writeFileSync(FOLLOWERS_PATH, JSON.stringify([], null, 2));
    }
}

function alreadyPublished(contentHash) {
    ensureStorage();
    try {
        const data = JSON.parse(fs.readFileSync(STORAGE_PATH, 'utf8'));
        return data.some(item => item.contentHash === contentHash);
    } catch (error) {
        console.error('Error reading published storage:', error.message);
        return false;
    }
}

function savePublished(item, fbResponseId) {
    ensureStorage();
    try {
        const data = JSON.parse(fs.readFileSync(STORAGE_PATH, 'utf8'));
        data.push({
            contentHash: item.contentHash,
            title: item.title,
            category: item.category,
            publishedAt: new Date().toISOString(),
            fbResponseId
        });
        fs.writeFileSync(STORAGE_PATH, JSON.stringify(data, null, 2));
    } catch (error) {
        console.error('Error saving to published storage:', error.message);
    }
}

async function getPageAccessToken(accessToken, pageId) {
    try {
        const response = await fetch(`https://graph.facebook.com/v27.0/me/accounts?access_token=${accessToken}`);
        const data = await response.json();

        if (data.error) {
            return accessToken;
        }

        if (data && data.data) {
            const matchedPage = data.data.find(p => p.id === pageId);
            if (matchedPage && matchedPage.access_token) {
                return matchedPage.access_token;
            }
        }
    } catch (error) {
        console.log("[FACEBOOK] Error auto-fetching page access token:", error.message);
    }
    return accessToken;
}

async function postToFacebook(message, imageUrl, imageBuffer, isPinned = false) {
    const pageId = process.env.FACEBOOK_PAGE_ID || 'me';
    let accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

    if (pageId !== 'me' && accessToken) {
        accessToken = await getPageAccessToken(accessToken, pageId);
    }

    const endpoint = (imageUrl || imageBuffer)
        ? `https://graph.facebook.com/v27.0/${pageId}/photos`
        : `https://graph.facebook.com/v27.0/${pageId}/feed`;

    let response;
    if (imageBuffer) {
        const formData = new FormData();
        formData.append('access_token', accessToken);
        formData.append('caption', message);
        formData.append('source', new Blob([imageBuffer], { type: 'image/jpeg' }), 'infographic.jpg');

        response = await fetch(endpoint, {
            method: "POST",
            body: formData
        });
    } else if (imageUrl) {
        response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: imageUrl, caption: message, access_token: accessToken })
        });
    } else {
        response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, access_token: accessToken })
        });
    }

    const data = await response.json();

    if (data.error) {
        console.error('Facebook API Error Details:', JSON.stringify(data.error, null, 2));
        throw new Error(data.error.message);
    }

    const postId = data.id || data.post_id;

    if (isPinned && postId) {
        try {
            await fetch(`https://graph.facebook.com/v27.0/${postId}?is_pinned=true&access_token=${accessToken}`, {
                method: "POST"
            });
        } catch (pinErr) {
            console.log(`[FACEBOOK] Could not pin post:`, pinErr.message);
        }
    }

    return data;
}

async function publishToFacebook(item, generatedContent, isPinned = false) {
    const accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

    if (!isPinned && alreadyPublished(item.contentHash)) {
        return { success: true, skipped: true };
    }

    const postMessage = generatedContent.caption;

    if (!accessToken || accessToken === 'your_facebook_access_token_here') {
        console.log(`[DRY RUN] Facebook Post Simulation for "${item.title}":\n${postMessage}`);
        savePublished(item, 'dry-run-id-' + Date.now());
        return { success: true, dryRun: true };
    }

    try {
        const data = await postToFacebook(postMessage, generatedContent.infographicUrl, generatedContent.imageBuffer, isPinned);
        const postId = data.id || data.post_id;
        savePublished(item, postId);
        return { success: true, id: postId };
    } catch (error) {
        console.error(`[ERROR] Failed to publish to Facebook:`, error.message);
        return { success: false, error: error.message };
    }
}

// Process new followers between runs: Send DM and post public welcome mention
async function processNewFollowers() {
    ensureStorage();
    const pageId = process.env.FACEBOOK_PAGE_ID;
    let accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

    if (!pageId || !accessToken || accessToken === 'your_facebook_access_token_here') {
        console.log('[FOLLOWERS] Facebook token/page ID not configured for live follower check.');
        return;
    }

    accessToken = await getPageAccessToken(accessToken, pageId);

    try {
        // Fetch recent conversations / messaging participants or page fans
        const response = await fetch(`https://graph.facebook.com/v27.0/${pageId}/conversations?access_token=${accessToken}`);
        const data = await response.json();

        if (data.error) {
            console.log('[FOLLOWERS] Notice fetching conversations:', data.error.message);
            return;
        }

        const knownFollowers = JSON.parse(fs.readFileSync(FOLLOWERS_PATH, 'utf8'));
        const knownIds = new Set(knownFollowers.map(f => f.id));
        const newFollowers = [];

        if (data && data.data) {
            for (const conv of data.data) {
                // Inspect participants in conversation
                if (conv.senders && conv.senders.data) {
                    for (const sender of conv.senders.data) {
                        if (sender.id !== pageId && !knownIds.has(sender.id)) {
                            newFollowers.push({ id: sender.id, name: sender.name || 'Valued Member' });
                            knownIds.add(sender.id);
                        }
                    }
                }
            }
        }

        if (newFollowers.length > 0) {
            console.log(`[FOLLOWERS] Detected ${newFollowers.length} new follower(s)!`);

            // 1. Send personal welcome message (DM) to each new follower
            for (const follower of newFollowers) {
                try {
                    const dmMessage = `Hi ${follower.name}! Welcome to Daily Opportunities Hub. We are thrilled to have you join our community! Whether you are searching for your next remote, hybrid, or physical role, or looking for career growth tips, we are here to help you win. Feel free to explore our pinned digest at the top of the page. Let us grow together!`;

                    await fetch(`https://graph.facebook.com/v27.0/me/messages?access_token=${accessToken}`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            recipient: { id: follower.id },
                            message: { text: dmMessage }
                        })
                    });
                    console.log(`[WELCOME DM] Sent personal welcome message to ${follower.name}`);
                } catch (dmErr) {
                    console.error(`[WELCOME DM ERROR] Failed to message ${follower.name}:`, dmErr.message);
                }
            }

            // 2. Publish public welcome post mentioning new followers' names
            const namesList = newFollowers.map(f => f.name).join(', ');
            const welcomePostCaption = `A massive welcome to our newest community members joining us today: ${namesList}!\n\nWe are excited to have you onboard as we share verified remote, hybrid, and physical job opportunities, plus expert career and interview tips.\n\nBe sure to check out our Pinned Opportunities Digest at the top of the page to explore active unexpired listings. Drop a comment below and let us know what career fields you are exploring!\n\n#DailyOpportunityHub #CommunityWelcome #CareerGrowth`;

            await postToFacebook(welcomePostCaption, null, null, false);
            console.log(`[WELCOME POST] Published public welcome post for new followers: ${namesList}`);

            // Save updated known followers
            fs.writeFileSync(FOLLOWERS_PATH, JSON.stringify([...knownFollowers, ...newFollowers], null, 2));
        } else {
            console.log('[FOLLOWERS] No new followers detected in this run.');
        }
    } catch (error) {
        console.error('[FOLLOWERS ERROR] Failed to process new followers:', error.message);
    }
}

module.exports = { alreadyPublished, publishToFacebook, processNewFollowers };
*/
const fs = require('fs');
const path = require('path');

const STORAGE_PATH = path.join(__dirname, '../storage/published.json');
const FOLLOWERS_PATH = path.join(__dirname, '../storage/known_followers.json');

function ensureStorage() {
    const dir = path.dirname(STORAGE_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(STORAGE_PATH)) {
        fs.writeFileSync(STORAGE_PATH, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(FOLLOWERS_PATH)) {
        fs.writeFileSync(FOLLOWERS_PATH, JSON.stringify([], null, 2));
    }
}

function alreadyPublished(contentHash) {
    if (!contentHash) return false;
    ensureStorage();
    try {
        const data = JSON.parse(fs.readFileSync(STORAGE_PATH, 'utf8'));
        return data.some(item => item.contentHash === contentHash);
    } catch (error) {
        console.error('Error reading published storage:', error.message);
        return false;
    }
}

function savePublished(item, fbResponseId) {
    ensureStorage();
    try {
        const data = JSON.parse(fs.readFileSync(STORAGE_PATH, 'utf8'));
        const entry = {
            contentHash: item.contentHash,
            title: item.title,
            category: item.category,
            publishedAt: new Date().toISOString(),
            fbResponseId
        };
        const existingIndex = data.findIndex(row => row.contentHash === item.contentHash);
        if (existingIndex >= 0) {
            data[existingIndex] = entry;
        } else {
            data.push(entry);
        }
        fs.writeFileSync(STORAGE_PATH, JSON.stringify(data, null, 2));
    } catch (error) {
        console.error('Error saving to published storage:', error.message);
    }
}

async function getPageAccessToken(accessToken, pageId) {
    try {
        const response = await fetch(`https://graph.facebook.com/v27.0/me/accounts?access_token=${accessToken}`);
        const data = await response.json();

        if (data.error) {
            return accessToken;
        }

        if (data && data.data) {
            const matchedPage = data.data.find(p => p.id === pageId);
            if (matchedPage && matchedPage.access_token) {
                return matchedPage.access_token;
            }
        }
    } catch (error) {
        console.log('[FACEBOOK] Error auto-fetching page access token:', error.message);
    }
    return accessToken;
}

async function postToFacebook(message, imageUrl, imageBuffer, isPinned = false) {
    const pageId = process.env.FACEBOOK_PAGE_ID || 'me';
    let accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

    if (pageId !== 'me' && accessToken) {
        accessToken = await getPageAccessToken(accessToken, pageId);
    }

    const endpoint = (imageUrl || imageBuffer)
        ? `https://graph.facebook.com/v27.0/${pageId}/photos`
        : `https://graph.facebook.com/v27.0/${pageId}/feed`;

    let response;
    if (imageBuffer) {
        const formData = new FormData();
        formData.append('access_token', accessToken);
        formData.append('caption', message);
        formData.append('source', new Blob([imageBuffer], { type: 'image/jpeg' }), 'infographic.jpg');

        response = await fetch(endpoint, {
            method: 'POST',
            body: formData
        });
    } else if (imageUrl) {
        response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: imageUrl, caption: message, access_token: accessToken })
        });
    } else {
        response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, access_token: accessToken })
        });
    }

    const data = await response.json();

    if (data.error) {
        console.error('Facebook API Error Details:', JSON.stringify(data.error, null, 2));
        throw new Error(data.error.message);
    }

    const postId = data.id || data.post_id;

    if (isPinned && postId) {
        try {
            await fetch(`https://graph.facebook.com/v27.0/${postId}?is_pinned=true&access_token=${accessToken}`, {
                method: 'POST'
            });
        } catch (pinErr) {
            console.log('[FACEBOOK] Could not pin post:', pinErr.message);
        }
    }

    return data;
}

async function publishToFacebook(item, generatedContent, isPinned = false) {
    const accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

    if (!isPinned && alreadyPublished(item.contentHash)) {
        console.log(`[SKIP] Already published: ${item.contentHash}`);
        return { success: true, skipped: true };
    }

    const postMessage = generatedContent && generatedContent.caption ? generatedContent.caption : '';

    if (!accessToken || accessToken === 'your_facebook_access_token_here') {
        console.log(`[DRY RUN] Facebook Post Simulation for "${item.title}":\n${postMessage}`);
        savePublished(item, 'dry-run-id-' + Date.now());
        return { success: true, dryRun: true };
    }

    try {
        const data = await postToFacebook(
            postMessage,
            generatedContent ? generatedContent.infographicUrl : null,
            generatedContent ? generatedContent.imageBuffer : null,
            isPinned
        );
        const postId = data.id || data.post_id;
        savePublished(item, postId);
        return { success: true, id: postId };
    } catch (error) {
        console.error('[ERROR] Failed to publish to Facebook:', error.message);
        return { success: false, error: error.message };
    }
}

async function processNewFollowers() {
    ensureStorage();
    const pageId = process.env.FACEBOOK_PAGE_ID;
    let accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

    if (!pageId || !accessToken || accessToken === 'your_facebook_access_token_here') {
        console.log('[FOLLOWERS] Facebook token/page ID not configured for live follower check.');
        return;
    }

    accessToken = await getPageAccessToken(accessToken, pageId);

    try {
        const response = await fetch(`https://graph.facebook.com/v27.0/${pageId}/conversations?access_token=${accessToken}`);
        const data = await response.json();

        if (data.error) {
            console.log('[FOLLOWERS] Notice fetching conversations:', data.error.message);
            return;
        }

        const knownFollowers = JSON.parse(fs.readFileSync(FOLLOWERS_PATH, 'utf8'));
        const knownIds = new Set(knownFollowers.map(f => f.id));
        const newFollowers = [];

        if (data && data.data) {
            for (const conv of data.data) {
                if (conv.senders && conv.senders.data) {
                    for (const sender of conv.senders.data) {
                        if (sender.id !== pageId && !knownIds.has(sender.id)) {
                            newFollowers.push({ id: sender.id, name: sender.name || 'Valued Member' });
                            knownIds.add(sender.id);
                        }
                    }
                }
            }
        }

        if (newFollowers.length > 0) {
            console.log(`[FOLLOWERS] Detected ${newFollowers.length} new follower(s)!`);

            for (const follower of newFollowers) {
                try {
                    const dmMessage = `Hi ${follower.name}! Welcome to Daily Opportunities Hub. We are thrilled to have you join our community! Whether you are searching for your next remote, hybrid, or physical role, or looking for career growth tips, we are here to help you win. Feel free to explore our pinned digest at the top of the page. Let us grow together!`;

                    await fetch(`https://graph.facebook.com/v27.0/me/messages?access_token=${accessToken}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            recipient: { id: follower.id },
                            message: { text: dmMessage }
                        })
                    });
                    console.log(`[WELCOME DM] Sent personal welcome message to ${follower.name}`);
                } catch (dmErr) {
                    console.error(`[WELCOME DM ERROR] Failed to message ${follower.name}:`, dmErr.message);
                }
            }

            const namesList = newFollowers.map(f => f.name).join(', ');
            const welcomePostCaption = `A massive welcome to our newest community members joining us today: ${namesList}!\n\nWe are excited to have you onboard as we share verified remote, hybrid, and physical job opportunities, plus expert career and interview tips.\n\nBe sure to check out our Pinned Opportunities Digest at the top of the page to explore active unexpired listings. Drop a comment below and let us know what career fields you are exploring!\n\n#DailyOpportunityHub #CommunityWelcome #CareerGrowth`;

            await postToFacebook(welcomePostCaption, null, null, false);
            console.log(`[WELCOME POST] Published public welcome post for new followers: ${namesList}`);

            fs.writeFileSync(FOLLOWERS_PATH, JSON.stringify([...knownFollowers, ...newFollowers], null, 2));
        } else {
            console.log('[FOLLOWERS] No new followers detected in this run.');
        }
    } catch (error) {
        console.error('[FOLLOWERS ERROR] Failed to process new followers:', error.message);
    }
}

module.exports = { alreadyPublished, publishToFacebook, processNewFollowers };
