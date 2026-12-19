const crypto = require('crypto');

function generateHash(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

const CAREER_TIPS_POOL = [
    {
        title: "Mastering the Remote Job Interview: 3 Essential Setup Tips",
        snippet: "Ensure your lighting, audio quality, and background are professional. Test your tech 15 minutes before the call, and always maintain direct eye contact through the camera lens."
    },
    {
        title: "How to Optimize Your Resume for ATS (Applicant Tracking Systems)",
        snippet: "Use standard section headings like Work Experience and Education. Avoid complex graphics or multi-column layouts, and strategically incorporate relevant keywords from the job description."
    },
    {
        title: "Answering 'Tell Me About Yourself' Like a Pro",
        snippet: "Keep your response under two minutes using the Present-Past-Future formula: start with your current professional role, highlight key milestones from your past experience, and share your future career direction."
    },
    {
        title: "Top 3 Soft Skills That Set Remote Candidates Apart",
        snippet: "Remote managers value proactive communication, independent time management, and documentation skills. Highlight examples of how you manage projects autonomously in your applications."
    },
    {
        title: "How to Follow Up After a Job Interview Without Being Annoying",
        snippet: "Send a concise, personalized thank-you email within 24 hours of your interview. Reference a specific point discussed during your conversation and reiterate your enthusiasm for the role."
    }
];

async function generateCareerTip() {
    const tip = CAREER_TIPS_POOL[Math.floor(Math.random() * CAREER_TIPS_POOL.length)];
    const rawString = `${tip.title}-${new Date().toISOString().split('T')[0]}`;

    const caption = `
**${tip.title}**

Professional growth requires continuous learning. Here is a practical tip to elevate your career and interview readiness:

- ${tip.snippet}
- Practice this approach before your next interview or application submission to stand out from the competition.

What is your number one strategy when preparing for interviews? Share your thoughts below.

#OpportunitiesAndInsightsAfrica #DailyOpportunityHub #CareerGrowth #InterviewTips
`.trim();

    return {
        title: tip.title,
        link: "https://github.com/abangaisaac13/Social-Media-Manager",
        category: "Career Tips",
        contentHash: generateHash(rawString),
        caption,
        infographicUrl: null,
        imageBuffer: null
    };
}

module.exports = { generateCareerTip };
