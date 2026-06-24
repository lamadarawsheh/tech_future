import Parser from 'rss-parser';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { writeClient } from '../lib/sanity';
import { sendMessage } from './ai';

const parser = new Parser();

const TARGET_SOURCES = [
    { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
    { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
    { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
    { name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
];

const clean = (str: string) => {
    if (!str) return '';
    // Remove markdown symbols AND leading colon/dashes that come from AI labels
    return str.replace(/[*#\[\]]/g, '').replace(/^[\s:：\-]+/, '').trim();
};

/**
 * Calculates reading time based on content length
 */
function calculateReadingTime(text: string): number {
    const wordsPerMinute = 200;
    const words = text.trim().split(/\s+/).length;
    return Math.max(1, Math.ceil(words / wordsPerMinute));
}

/**
 * Robust Deep Crawling: Fetches the full text content from an article URL
 */
async function crawlFullArticle(url: string): Promise<{ content: string }> {
    try {
        console.log(`Deep Crawling: ${url}...`);
        const { data } = await axios.get(url, {
            timeout: 10000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });
        const $ = cheerio.load(data);
        $('script, style, nav, footer, header, ads, iframe, .sidebar, .comments').remove();

        const selectors = ['article', '.article-content', '.post-content', '.entry-content', 'main', '#main-content', '.blog-post', '.post-body'];
        let articleText = '';
        for (const selector of selectors) {
            const found = $(selector).text().trim();
            if (found.length > articleText.length) articleText = found;
        }

        articleText = articleText.replace(/\s+/g, ' ').trim().slice(0, 6000);
        return { content: articleText };
    } catch (err) {
        console.error(`Crawl failed for ${url}:`, err);
        return { content: '' };
    }
}

async function uploadImageToSanity(url: string) {
    if (!url || !url.startsWith('http')) return null;
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const asset = await writeClient.assets.upload('image', buffer, {
            filename: `crawl-news-${Date.now()}.jpg`,
            contentType: 'image/jpeg'
        });
        return { _type: 'image', asset: { _type: 'reference', _ref: asset._id } };
    } catch (err) { return null; }
}

async function getOrCreateBotAuthor(): Promise<string> {
    const name = "Bot & Beam Team";
    const existing = await writeClient.fetch(`*[_type == "author" && name == $name][0]._id`, { name });
    if (existing) return existing;
    return (await writeClient.create({
        _type: 'author',
        name,
        slug: { _type: 'slug', current: 'bot-beam-team' },
        bio: [{ _type: 'block', children: [{ _type: 'span', text: 'Official Bot & Beam Team deep crawler.' }], style: 'normal' }]
    }))._id;
}

// --- FIXED CATEGORY LIST ---
// Bot will always map to one of these clean categories
const ALLOWED_EN_CATEGORIES: Record<string, { title: string; description: string; color: string }> = {
    'ai': { title: 'AI & Machine Learning', description: 'Latest advancements in artificial intelligence and machine learning.', color: 'blue' },
    'web': { title: 'Web Development', description: 'Modern web technologies, frameworks, and best practices.', color: 'green' },
    'security': { title: 'Cybersecurity', description: 'Protecting systems, networks, and programs from digital attacks.', color: 'red' },
    'gaming': { title: 'Gaming & Tech', description: 'Gaming industry news, hardware, and technology.', color: 'purple' },
    'mobile': { title: 'Mobile & Cloud', description: 'Mobile development, cloud infrastructure, and DevOps.', color: 'yellow' },
    'science': { title: 'Science & Research', description: 'Cutting-edge research, scientific breakthroughs, and discoveries.', color: 'pink' },
    'general': { title: 'General Tech', description: 'General technology news, trends, and insights.', color: 'blue' },
};

const ALLOWED_AR_CATEGORIES: Record<string, { title: string; description: string }> = {
    'ai': { title: 'الذكاء الاصطناعي والتعلم الآلي', description: 'آخر التطورات في الذكاء الاصطناعي وتعلم الآلة.' },
    'web': { title: 'تطوير الويب', description: 'تقنيات وأطر عمل الويب الحديثة وأفضل الممارسات.' },
    'security': { title: 'الأمن السيبراني', description: 'حماية الأنظمة والشبكات والبرامج من الهجمات الرقمية.' },
    'gaming': { title: 'الألعاب والتقنية', description: 'أخبار صناعة الألعاب والأجهزة والتكنولوجيا.' },
    'mobile': { title: 'الجوال والحوسبة السحابية', description: 'تطوير التطبيقات والبنية التحتية السحابية.' },
    'science': { title: 'العلوم والبحث', description: 'أبحاث علمية متطورة واكتشافات وابتكارات.' },
    'general': { title: 'تقنية عامة', description: 'أخبار التكنولوجيا العامة والاتجاهات والرؤى.' },
};

function mapToAllowedCategory(aiSuggestedTitle: string, lang: 'en' | 'ar'): string {
    const t = aiSuggestedTitle.toLowerCase();
    let key = 'general';
    if (t.includes('ai') || t.includes('machine') || t.includes('deep learn') || t.includes('ذكاء') || t.includes('تعلم')) key = 'ai';
    else if (t.includes('security') || t.includes('cyber') || t.includes('أمن')) key = 'security';
    else if (t.includes('gam') || t.includes('console') || t.includes('ألعاب')) key = 'gaming';
    else if (t.includes('web') || t.includes('frontend') || t.includes('javascript') || t.includes('تطوير')) key = 'web';
    else if (t.includes('mobile') || t.includes('cloud') || t.includes('جوال') || t.includes('سحابي')) key = 'mobile';
    else if (t.includes('science') || t.includes('research') || t.includes('علوم') || t.includes('بحث')) key = 'science';
    return key;
}

async function getOrCreateCategory(aiTitle: string, lang: string): Promise<string> {
    const key = mapToAllowedCategory(aiTitle, lang as 'en' | 'ar');

    // Use the same SLUG structure as the migration script to avoid duplicates
    const slugMap: Record<string, string> = {
        'ai': 'ai-machine-learning',
        'web': 'web-development',
        'gaming': 'gaming-tech',
        'science': 'science-research',
        'security': 'cybersecurity',
        'general': 'general-tech',
        'mobile': 'mobile-cloud' // Added fallback for mobile
    };

    const slug = slugMap[key] || 'general-tech';
    const catData = lang === 'ar' ? ALLOWED_AR_CATEGORIES[key] : ALLOWED_EN_CATEGORIES[key];

    // Check if category exists by SLUG
    const existing = await writeClient.fetch(`*[_type == "category" && slug.current == $slug][0]._id`, { slug });
    if (existing) return existing;

    return (await writeClient.create({
        _type: 'category',
        title: catData.title,
        slug: { _type: 'slug', current: slug },
        description: catData.description,
        color: (catData as any).color || 'blue'
    }))._id;
}

async function linkTranslations(enDocId: string, arDocId: string) {
    try {
        await writeClient.create({
            _type: 'translation.metadata',
            translations: [
                { _key: 'en', value: { _type: 'reference', _ref: enDocId } },
                { _key: 'ar', value: { _type: 'reference', _ref: arDocId } }
            ]
        });
    } catch (err) { }
}

export const syncLatestNews = async () => {
    const results = [];
    const authorId = await getOrCreateBotAuthor();

    console.log(`\n🚀 Starting News Sync (Sources: ${TARGET_SOURCES.length})`);

    for (const source of TARGET_SOURCES) {
        if (results.length >= 5) break;
        try {
            console.log(`\n📡 Checking source: ${source.name} (${source.url})`);
            const feed = await parser.parseURL(source.url);
            const latestItems = feed.items.slice(0, 3);
            console.log(`   Fetched ${feed.items.length} items. Processing top ${latestItems.length}...`);

            for (const item of latestItems) {
                if (results.length >= 5) break;

                const url = item.link || item.guid || '';
                if (!url) {
                    console.log(`   ⚠️ Skip: No URL found for item "${item.title}"`);
                    continue;
                }

                const existing = await writeClient.fetch(`*[_type == "blogPost" && sourceUrl == $url][0]`, { url });
                if (existing) {
                    console.log(`   ⏭️ Skip: Already exists - "${item.title}"`);
                    continue;
                }

                console.log(`   🆕 New Article: "${item.title}"`);
                console.log(`     URL: ${url}`);

                // Crawl for content
                const { content: fullText } = await crawlFullArticle(url);
                const finalTextForAI = fullText.length > 300 ? fullText : (item.content || item.contentSnippet || '');
                if (finalTextForAI.length < 100) continue;

                const basePrompt = (lang: string) => `
                    Act as a professional tech journalist. Write a detailed, HIGH-QUALITY, LONG article based on this news:
                    CONTENT: ${finalTextForAI.slice(0, 5000)}
                    Respond in ${lang === 'ar' ? 'Arabic' : 'English'}. 
                    Labels MUST be English: [TITLE], [EXCERPT], [CATEGORY], [CONTENT], [TAGS].
                `;

                // IMPORTANT: Process sequentially with a delay to avoid Groq Rate Limits (TPM)
                console.log(`Engine: Processing "${item.title}"...`);
                const enRes = await sendMessage([], basePrompt('en'), 'en');

                // Small delay to prevent rate limiting on the second request
                await new Promise(resolve => setTimeout(resolve, 2000));

                const arRes = await sendMessage([], basePrompt('ar'), 'ar');

                if (enRes.success && arRes.success) {
                    const enP = parseAIResponse(enRes.message);
                    const arP = parseAIResponse(arRes.message);

                    // STRICT VALIDATION: Ensure BOTH languages have real content and titles
                    if (!enP.content || enP.content.length < 300 || !arP.content || arP.content.length < 300) {
                        console.log(`Skipping "${item.title}": Insufficient AI content generated for one or both languages.`);
                        continue;
                    }

                    if (!arP.title || arP.title.length < 5) {
                        console.log(`Skipping "${item.title}": Valid Arabic title was not generated.`);
                        continue;
                    }

                    // Use the same key so both EN/AR categories are consistent
                    const enCat = await getOrCreateCategory(enP.category || 'general', 'en');
                    const arCat = await getOrCreateCategory(arP.category || 'general', 'ar');

                    // ALWAYS generate an abstract tech image — no people, no faces
                    const safeImagePrompt = `abstract technology concept, ${enP.title}, futuristic digital art, no people, no faces, no humans, cinematic lighting, 4k`;
                    const aiImgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(safeImagePrompt)}&width=1280&height=720&nologo=true&seed=${Date.now()}`;
                    const finalImage = await uploadImageToSanity(aiImgUrl);

                    const readingMinutes = calculateReadingTime(enP.content);

                    const common = {
                        author: { _type: 'reference', _ref: authorId },
                        publishedDate: new Date().toISOString(),
                        image: finalImage,
                        sourceUrl: item.link,
                        featured: true,
                        allowComments: true,
                        readingTime: readingMinutes
                    };

                    const enDoc = await writeClient.create({
                        ...common,
                        _type: 'blogPost',
                        title: clean(enP.title),
                        slug: { _type: 'slug', current: generateSlug(clean(enP.title)) + '-' + Math.random().toString(36).substring(2, 6) },
                        excerpt: clean(enP.excerpt),
                        categories: [{ _type: 'reference', _ref: enCat, _key: 'en' }],
                        content: processContentToBlocks(enP.content),
                        tags: enP.tags.map(t => clean(t)),
                        language: 'en'
                    });

                    const arDoc = await writeClient.create({
                        ...common,
                        _type: 'blogPost',
                        title: clean(arP.title),
                        slug: { _type: 'slug', current: generateSlug(clean(enP.title)) + '-ar-' + Math.random().toString(36).substring(2, 6) },
                        excerpt: clean(arP.excerpt),
                        categories: [{ _type: 'reference', _ref: arCat, _key: 'ar' }],
                        content: processContentToBlocks(arP.content),
                        tags: arP.tags.map(t => clean(t)),
                        language: 'ar'
                    });

                    await linkTranslations(enDoc._id, arDoc._id);
                    results.push(enDoc, arDoc);
                    console.log(`Synced Bilingual: ${enDoc.title} (${readingMinutes} min read)`);
                } else {
                    console.log(`Skipping "${item.title}": AI Generation service returned an error.`);
                }
            }
        } catch (err) { }
    }
    return results;
};

function processContentToBlocks(text: string) {
    return text.split('\n').filter(p => p.trim()).map((para, i) => {
        const cleanPara = para.trim();
        const blockId = `b-${i}-${Math.random().toString(36).substring(2, 7)}`;
        if (cleanPara.startsWith('##')) {
            return { _type: 'block', _key: blockId, style: 'h2', children: [{ _type: 'span', _key: 's1', text: clean(cleanPara) }], markDefs: [] };
        }
        const parts = cleanPara.split(/(\*\*.*?\*\*)/);
        const children = parts.map((part, pi) => {
            const isBold = part.startsWith('**') && part.endsWith('**');
            return { _type: 'span', _key: `s-${pi}-${Math.random().toString(36).substring(2, 5)}`, text: isBold ? part.slice(2, -2) : part, marks: isBold ? ['strong'] : [] };
        });
        return { _type: 'block', _key: blockId, style: 'normal', children, markDefs: [] };
    });
}

function parseAIResponse(text: string) {
    const res = { title: '', excerpt: '', category: '', content: '', tags: [] as string[] };
    const labels = ['TITLE', 'EXCERPT', 'CATEGORY', 'CONTENT', 'TAGS'];
    const parts = text.split(/\**\[(TITLE|EXCERPT|CATEGORY|CONTENT|TAGS)\]\**/i);
    for (let i = 1; i < parts.length; i += 2) {
        const label = parts[i].toUpperCase();
        let body = parts[i + 1]?.trim() || '';
        labels.forEach(l => {
            const labelRegex = new RegExp(`\\**\\[${l}\\]\\**`, 'gi');
            body = body.replace(labelRegex, '').trim();
        });
        if (label === 'TITLE') res.title = body;
        if (label === 'EXCERPT') res.excerpt = body;
        if (label === 'CATEGORY') res.category = body;
        if (label === 'CONTENT') res.content = body;
        if (label === 'TAGS') res.tags = body.split(/[,،]+/).map(t => clean(t)).filter(t => t);
    }
    return res;
}

function generateSlug(t: string) { return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); }
