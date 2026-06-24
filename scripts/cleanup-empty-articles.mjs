/**
 * Cleanup Script: Removes blog posts with empty content
 * and their associated translation.metadata documents.
 * 
 * Run with: node scripts/cleanup-empty-articles.mjs
 */

import { createClient } from '@sanity/client';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Manually load .env file without needing the dotenv package
try {
    const envFile = readFileSync(resolve(process.cwd(), '.env'), 'utf-8');
    envFile.split('\n').forEach(line => {
        const [key, ...vals] = line.split('=');
        if (key && vals.length) {
            process.env[key.trim()] = vals.join('=').trim().replace(/^["']|["']$/g, '');
        }
    });
} catch (e) {
    // .env not found, rely on existing env vars
}


// ✅ PROTECTED: These articles will NEVER be deleted
const PROTECTED_TITLES = [
    "Getting Started with JavaScript: Core Concepts Every Developer Should Know",
    "قم ببناء أداتك الأولى للذكاء الاصطناعي: ملخص نصوص بسيط",
    "Build Your First AI Tool: A Simple Text Summarizer",
    "فهم الدوال في JavaScript",
    "ما هو تعلم الآلة؟",
    "What Is Machine Learning and Why It Matters Today",
];

const client = createClient({
    projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
    dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
    token: process.env.NEXT_PUBLIC_SANITY_TOKEN,
    apiVersion: '2024-01-01',
    useCdn: false,
});

async function cleanup() {
    console.log('🔍 Finding junk articles...\n');

    // Catch all articles by Bot & Beam Team that are likely junk
    const botAuthorId = await client.fetch(`*[_type == "author" && name == "Bot & Beam Team"][0]._id`);
    if (!botAuthorId) {
        console.log('❌ Bot & Beam Team author not found.');
        return;
    }

    const candidates = await client.fetch(`
        *[_type == "blogPost" && author._ref == $authorId] {
            _id,
            title,
            language,
            "contentLen": length(pt::text(content))
        }
    `, { authorId: botAuthorId });

    if (candidates.length === 0) {
        console.log('✅ No bot articles found.');
        return;
    }

    // Filter: keep protected titles, delete the rest that are junk
    const toDelete = candidates.filter(post => {
        // Always protect the listed articles
        const isProtected = PROTECTED_TITLES.some(title =>
            post.title?.trim().toLowerCase() === title.trim().toLowerCase()
        );
        if (isProtected) {
            console.log(`🛡️  Keep: "${post.title}"`);
            return false;
        }

        const title = post.title?.trim() || '';
        const isBadTitle =
            !title ||                          // empty / null
            title === 'Untitled' ||            // literal "Untitled"
            /^["':：]/.test(title) ||          // starts with quote or colon
            title.startsWith(': ') ||           // AI label leak
            title.includes('EXCERPT') ||        // AI label in title
            title.includes('[TITLE]');           // AI label in title

        const hasNoContent = (post.contentLen || 0) < 100;

        return isBadTitle || hasNoContent;
    });

    if (toDelete.length === 0) {
        console.log('\n✅ No junk articles found. Done!');
        return;
    }

    console.log(`\n🗑️  Will delete ${toDelete.length} junk article(s):\n`);
    toDelete.forEach(p => console.log(`   - [${p.language}] "${p.title || '(no title)'}"`));
    console.log('');

    for (const post of toDelete) {
        process.stdout.write(`\n🗑️  Deleting "${post.title || '(Untitled)'}"...`);

        try {
            // 1. Delete translation.metadata if it references this post
            const metadataDoc = await client.fetch(`
                *[_type == "translation.metadata" && $id in translations[].value._ref][0] { _id }
            `, { id: post._id });

            if (metadataDoc) {
                await client.delete(metadataDoc._id);
                process.stdout.write(' [meta deleted]');
            }

            // 2. Delete the post
            await client.delete(post._id);
            console.log(' ✅');
        } catch (err) {
            console.log(` ❌ Error: ${err.message}`);
        }
    }

    console.log('\n\n🎉 Cleanup complete!');
}

// Maps a messy category title to a clean key
function mapTitleToKey(title = '') {
    const t = title.toLowerCase();
    if (t.includes('ai') || t.includes('machine') || t.includes('deep learn') || t.includes('artificial') || t.includes('natural language') || t.includes('image gen') || t.includes('future tech') || t.includes('research')) return 'ai';
    if (t.includes('security') || t.includes('cyber')) return 'security';
    if (t.includes('gam') || t.includes('console')) return 'gaming';
    if (t.includes('web') || t.includes('frontend') || t.includes('javascript')) return 'web';
    if (t.includes('mobile') || t.includes('cloud') || t.includes('devops')) return 'mobile';
    if (t.includes('science') || t.includes('politics') || t.includes('ethics')) return 'science';
    return 'general';
}

const CLEAN_CATS = {
    ai: { title: 'AI & Machine Learning', description: 'Latest advancements in artificial intelligence and machine learning.', color: 'blue' },
    web: { title: 'Web Development', description: 'Modern web technologies, frameworks, and best practices.', color: 'green' },
    security: { title: 'Cybersecurity', description: 'Protecting systems, networks, and programs from digital attacks.', color: 'red' },
    gaming: { title: 'Gaming & Tech', description: 'Gaming industry news, hardware, and technology.', color: 'purple' },
    mobile: { title: 'Mobile & Cloud', description: 'Mobile development, cloud infrastructure, and DevOps.', color: 'yellow' },
    science: { title: 'Science & Research', description: 'Cutting-edge research, scientific breakthroughs, and discoveries.', color: 'pink' },
    general: { title: 'General Tech', description: 'General technology news, trends, and insights.', color: 'blue' },
};

async function getOrCreateCleanCat(key) {
    const cat = CLEAN_CATS[key];
    const slug = cat.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const existing = await client.fetch(`*[_type == "category" && slug.current == $slug][0]._id`, { slug });
    if (existing) return existing;
    const created = await client.create({ _type: 'category', title: cat.title, slug: { _type: 'slug', current: slug }, description: cat.description, color: cat.color });
    console.log(`\n   ✨ Created clean category: "${cat.title}"`);
    return created._id;
}

async function cleanupCategories() {
    console.log('\n\n🔍 Finding junk categories...\n');
    const allCategories = await client.fetch(`*[_type == "category"] { _id, title, description }`);

    const junk = allCategories.filter(cat => {
        const title = cat.title?.trim() || '';
        const desc = cat.description?.trim() || '';
        const badTitle = !title || title === 'Untitled' || /^[":：,]/.test(title) || title.includes(',');
        const badDesc = desc.includes('🤖') || desc.includes('📖') || desc.includes('Here are some articles') ||
            desc.includes('إليك بعض المقالات') || desc.includes('TechCrunch') ||
            desc.includes('note that') || desc.includes('فئة تقنيات عامة') ||
            desc.includes('فئة تقنيات');
        return badTitle || badDesc;
    });

    if (junk.length === 0) { console.log('✅ No junk categories found.'); return; }
    console.log(`Found ${junk.length} junk categories. Re-assigning articles then deleting...\n`);

    for (const cat of junk) {
        process.stdout.write(`\n♻️  "${cat.title || '(no title)'}"...`);
        try {
            // Find all articles referencing this junk category
            const articles = await client.fetch(
                `*[_type == "blogPost" && $id in categories[]._ref] { _id }`,
                { id: cat._id }
            );

            if (articles.length > 0) {
                const key = mapTitleToKey(cat.title || '');
                const cleanId = await getOrCreateCleanCat(key);
                for (const art of articles) {
                    await client.patch(art._id)
                        .set({ categories: [{ _type: 'reference', _ref: cleanId, _key: key }] })
                        .commit();
                }
                process.stdout.write(` [${articles.length} articles re-assigned]`);
            }

            await client.delete(cat._id);
            console.log(' ✅');
        } catch (err) {
            console.log(` ❌ ${err.message}`);
        }
    }
    console.log('\n✅ Category cleanup complete!');
}

async function run() {
    await cleanup();
    await cleanupCategories();
    console.log('\n\n🎉 All done!');
}

run().catch(console.error);
