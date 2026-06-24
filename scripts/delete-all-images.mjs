/**
 * Delete all images from all blog posts in Sanity.
 * Also deletes the actual image assets from storage.
 *
 * Run: node scripts/delete-all-images.mjs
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
    console.log('🔍 Fetching all blog posts with images...\n');

    const posts = await client.fetch(`
        *[_type == "blogPost" && defined(image.asset)] {
            _id,
            title,
            "assetRef": image.asset._ref
        }
    `);

    console.log(`Found ${posts.length} posts with images.\n`);

    if (posts.length === 0) {
        console.log('✅ No images to delete.');
        return;
    }

    // Collect unique asset IDs to delete after unlinking
    const assetIds = [...new Set(posts.map(p => p.assetRef).filter(Boolean))];

    // Step 1: Remove image field from every post
    console.log('🗑️  Removing image field from all posts...\n');
    let unlinked = 0;
    for (const post of posts) {
        process.stdout.write(`   Unlinking image from "${(post.title || 'Untitled').slice(0, 60)}"... `);
        try {
            await client.patch(post._id).unset(['image']).commit();
            console.log('✅');
            unlinked++;
        } catch (err) {
            console.log(`❌ ${err.message}`);
        }
    }

    // Step 2: Delete actual image assets from Sanity storage
    console.log(`\n🗑️  Deleting ${assetIds.length} image asset(s) from Sanity storage...\n`);
    let deleted = 0;
    for (const assetId of assetIds) {
        process.stdout.write(`   Deleting asset ${assetId}... `);
        try {
            await client.delete(assetId);
            console.log('✅');
            deleted++;
        } catch (err) {
            // Asset may still be referenced elsewhere — skip
            console.log(`⚠️  ${err.message.slice(0, 80)}`);
        }
    }

    console.log(`\n\n📊 Summary:`);
    console.log(`   🔗 Posts unlinked: ${unlinked} / ${posts.length}`);
    console.log(`   🗃️  Assets deleted: ${deleted} / ${assetIds.length}`);
    console.log('\n🎉 Done! All article images have been removed.');
}

run().catch(console.error);
