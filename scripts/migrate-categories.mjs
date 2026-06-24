/**
 * Category Migration Script
 * Consolidates all messy categories into a clean, structured set.
 * Run: node scripts/migrate-categories.mjs
 */

import { createClient } from '@sanity/client';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load .env
try {
    const envFile = readFileSync(resolve(process.cwd(), '.env'), 'utf-8');
    envFile.split('\n').forEach(line => {
        const [key, ...vals] = line.split('=');
        if (key && vals.length) process.env[key.trim()] = vals.join('=').trim().replace(/^["']|["']$/g, '');
    });
} catch (e) { }

const client = createClient({
    projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
    dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
    token: process.env.NEXT_PUBLIC_SANITY_TOKEN,
    apiVersion: '2024-01-01',
    useCdn: false,
});

// ============================================================
// FINAL CATEGORY STRUCTURE — This is the source of truth
// ============================================================
const FINAL_CATEGORIES = [
    {
        key: 'ai',
        slug: 'ai-machine-learning',
        en: { title: 'AI & Machine Learning', description: 'Exploring the latest breakthroughs in artificial intelligence, machine learning, deep learning, and natural language processing.' },
        ar: { title: 'الذكاء الاصطناعي والتعلم الآلي', description: 'استكشاف آخر التطورات في الذكاء الاصطناعي وتعلم الآلة والتعلم العميق.' },
        color: 'blue',
        icon: 'smart_toy',
        // Old category titles to merge INTO this one
        mergeFrom: ['AI & Machine Learning', 'Machine Learning', 'Natural Language Processing', 'Emerging Tech', 'AI Research', 'General Tech', 'Emerging Technology, Politics, Ethics', 'AI Research, Future Tech', 'Artificial Intelligence, Machine Learning, Image Generation', 'AI & Machine Learning, Telecommunications, Network Automation', 'AI & Machine Learning, Security'],
    },
    {
        key: 'web',
        slug: 'web-development',
        en: { title: 'Web Development', description: 'Modern web technologies, frameworks, tools, and best practices for building exceptional web experiences.' },
        ar: { title: 'تطوير الويب', description: 'تقنيات وأطر عمل الويب الحديثة وأفضل الممارسات لبناء تجارب ويب استثنائية.' },
        color: 'green',
        icon: 'code',
        mergeFrom: ['Javascript', 'Web Development'],
    },
    {
        key: 'gaming',
        slug: 'gaming-tech',
        en: { title: 'Gaming & Tech', description: 'The latest in gaming hardware, software, industry news, and the technology powering next-generation gaming.' },
        ar: { title: 'الألعاب والتقنية', description: 'أحدث أخبار صناعة الألعاب والأجهزة والتكنولوجيا التي تدعم الجيل القادم من الألعاب.' },
        color: 'purple',
        icon: 'sports_esports',
        mergeFrom: ['Gaming & Tech', 'Gaming & Emerging Tech', 'Gaming, Tech Reviews'],
    },
    {
        key: 'science',
        slug: 'science-research',
        en: { title: 'Science & Research', description: 'Cutting-edge scientific research, breakthroughs, discoveries, and their real-world implications.' },
        ar: { title: 'العلوم والبحث', description: 'أبحاث علمية متطورة واكتشافات وابتكارات وآثارها على العالم الحقيقي.' },
        color: 'pink',
        icon: 'science',
        mergeFrom: ['Science & Research'],
    },
    {
        key: 'security',
        slug: 'cybersecurity',
        en: { title: 'Cybersecurity', description: 'Protecting systems, networks, and data from digital threats, with coverage of the latest vulnerabilities and defenses.' },
        ar: { title: 'الأمن السيبراني', description: 'حماية الأنظمة والشبكات والبيانات من التهديدات الرقمية مع تغطية أحدث الثغرات والدفاعات.' },
        color: 'red',
        icon: 'security',
        mergeFrom: ['Cybersecurity'],
    },
    {
        key: 'general',
        slug: 'general-tech',
        en: { title: 'General Tech', description: 'A broad look at technology news, trends, and insights shaping our digital world.' },
        ar: { title: 'تقنية عامة', description: 'نظرة شاملة على أخبار التكنولوجيا والاتجاهات والرؤى التي تشكل عالمنا الرقمي.' },
        color: 'blue',
        icon: 'devices',
        mergeFrom: ['General Tech', 'Tech & Music', 'Music, Technology, Arts', 'Culture & Entertainment', 'Tech & Culture'],
    },
];

// ============================================================
// MIGRATION LOGIC
// ============================================================
async function migrate() {
    console.log('🚀 Starting Category Migration...\n');

    // Step 1: Fetch all existing categories
    const existing = await client.fetch(`*[_type == "category"] { _id, title, slug }`);
    console.log(`Found ${existing.length} existing categories.\n`);

    // Step 2: Create or update each final category
    const finalCatIds = {}; // key => _id
    for (const cat of FINAL_CATEGORIES) {
        let existing_en = await client.fetch(`*[_type == "category" && slug.current == $slug][0]._id`, { slug: cat.slug });
        if (!existing_en) {
            const created = await client.create({
                _type: 'category',
                title: cat.en.title,
                slug: { _type: 'slug', current: cat.slug },
                description: cat.en.description,
                color: cat.color,
            });
            existing_en = created._id;
            console.log(`✨ Created: "${cat.en.title}"`);
        } else {
            // Update description/color to ensure it's clean
            await client.patch(existing_en).set({
                title: cat.en.title,
                description: cat.en.description,
                color: cat.color,
            }).commit();
            console.log(`✅ Updated: "${cat.en.title}"`);
        }
        finalCatIds[cat.key] = existing_en;
    }

    console.log('\n📦 Re-assigning articles to clean categories...\n');

    // Step 3: For each old category, find its articles and re-assign
    for (const cat of FINAL_CATEGORIES) {
        const cleanId = finalCatIds[cat.key];
        for (const oldTitle of cat.mergeFrom) {
            const oldCat = existing.find(c => c.title?.trim() === oldTitle.trim());
            if (!oldCat) continue;
            if (oldCat._id === cleanId) continue; // same doc, skip

            // Find articles pointing to this old category
            const arts = await client.fetch(`*[_type == "blogPost" && $id in categories[]._ref] { _id }`, { id: oldCat._id });
            if (arts.length > 0) {
                for (const art of arts) {
                    await client.patch(art._id)
                        .set({ categories: [{ _type: 'reference', _ref: cleanId, _key: cat.key }] })
                        .commit();
                }
                console.log(`   ↳ Moved ${arts.length} articles from "${oldTitle}" → "${FINAL_CATEGORIES.find(f => f.key === cat.key).en.title}"`);
            }

            // Delete the old category
            try {
                await client.delete(oldCat._id);
                console.log(`   🗑️  Deleted old category: "${oldTitle}"`);
            } catch (e) {
                console.log(`   ⚠️  Could not delete "${oldTitle}": ${e.message}`);
            }
        }
    }

    // Step 4: Delete any remaining uncategorized/junk categories
    const remaining = await client.fetch(`*[_type == "category"] { _id, title }`);
    const finalSlugs = FINAL_CATEGORIES.map(c => c.slug);
    const finalIds = Object.values(finalCatIds);

    for (const cat of remaining) {
        if (finalIds.includes(cat._id)) continue;
        // Leftover — assign its articles to General Tech and delete
        const arts = await client.fetch(`*[_type == "blogPost" && $id in categories[]._ref] { _id }`, { id: cat._id });
        for (const art of arts) {
            await client.patch(art._id)
                .set({ categories: [{ _type: 'reference', _ref: finalCatIds['general'], _key: 'general' }] })
                .commit();
        }
        try {
            await client.delete(cat._id);
            console.log(`\n🗑️  Deleted leftover: "${cat.title}" (${arts.length} articles → General Tech)`);
        } catch (e) {
            console.log(`\n⚠️  Could not delete "${cat.title}": ${e.message}`);
        }
    }

    console.log('\n\n🎉 Migration complete! Your categories are now:\n');
    FINAL_CATEGORIES.forEach(c => console.log(`   ✅ ${c.en.title} (${c.ar.title})`));
}

migrate().catch(console.error);
