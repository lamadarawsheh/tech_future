/**
 * Quick Sanity Status Check
 * Shows total posts, categories, and latest 5 posts.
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

async function run() {
    console.log('📊 Fetching Sanity Status...\n');

    const [postCount, categories, latestPosts] = await Promise.all([
        client.fetch('count(*[_type == "blogPost"])'),
        client.fetch('*[_type == "category"] { title, "slug": slug.current }'),
        client.fetch('*[_type == "blogPost"] | order(_createdAt desc)[0...5] { title, language, "category": categories[0]->title }')
    ]);

    console.log(`📝 Total Blog Posts: ${postCount}`);
    console.log(`📁 Total Categories: ${categories.length}`);

    console.log('\n🗂️  Category Slugs:');
    categories.forEach(c => console.log(`   - ${c.slug} (${c.title})`));

    console.log('\n🆕 Latest 5 Posts:');
    latestPosts.forEach(p => console.log(`   [${p.language}] ${p.title} -> ${p.category || 'No Category'}`));
}

run().catch(console.error);
