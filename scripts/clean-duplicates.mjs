/**
 * Duplicate Post Cleaner
 * Identifies and removes exact duplicate blog posts (same title and language).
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
    console.log('🔍 Scanning for duplicate posts...\n');

    const posts = await client.fetch(`*[_type == "blogPost"] { _id, title, language, _createdAt }`);

    // Group posts by unique combination of title and language
    const groups = {};
    posts.forEach(p => {
        const key = `${p.title}_${p.language}`;
        if (!groups[key]) groups[key] = [];
        groups[key].push(p);
    });

    let deleted = 0;
    for (const key in groups) {
        if (groups[key].length > 1) {
            // Sort by creation date (keep the oldest one)
            const sorted = groups[key].sort((a, b) => new Date(a._createdAt).getTime() - new Date(b._createdAt).getTime());
            const [keep, ...toDelete] = sorted;

            console.log(`⚠️ Found ${groups[key].length} copies of "${keep.title}" [${keep.language}]`);
            for (const doc of toDelete) {
                process.stdout.write(`   🗑️ Deleting duplicate ${doc._id}... `);
                await client.delete(doc._id);
                console.log('✅');
                deleted++;
            }
        }
    }

    if (deleted === 0) {
        console.log('✅ No duplicates found.');
    } else {
        console.log(`\n🎉 Successfully removed ${deleted} duplicate(s).`);
    }
}

run().catch(console.error);
