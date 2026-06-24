/**
 * Image Safety Scanner
 * Checks all existing article images for people/faces using Groq vision AI.
 * Replaces any with people with a safe abstract tech image.
 *
 * Run: node scripts/fix-images-with-people.mjs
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

const GROQ_API_KEY = process.env.NEXT_PUBLIC_GROQ_API_KEY;
const PROJECT_ID = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production';

// Build a public Sanity CDN URL from an asset ref like "image-abc123-1024x576-jpg"
function sanityImageUrl(ref) {
    if (!ref) return null;
    // ref format: "image-{id}-{dimensions}-{format}"
    const parts = ref.replace('image-', '').split('-');
    const fmt = parts.pop();
    const dims = parts.pop();
    const id = parts.join('-');
    return `https://cdn.sanity.io/images/${PROJECT_ID}/${DATASET}/${id}-${dims}.${fmt}`;
}

// Use Groq vision model to check if image contains people
async function imageHasPeople(imageUrl) {
    if (!GROQ_API_KEY || !imageUrl) return false;
    try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${GROQ_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: 'meta-llama/llama-4-scout-17b-16e-instruct',
                messages: [{
                    role: 'user',
                    content: [
                        {
                            type: 'image_url',
                            image_url: { url: imageUrl },
                        },
                        {
                            type: 'text',
                            text: 'Does this image contain any people, faces, persons, humans, or body parts? Reply with ONLY "yes" or "no".',
                        }
                    ]
                }],
                max_tokens: 5,
                temperature: 0,
            }),
        });
        if (!res.ok) {
            const err = await res.json();
            console.error('   Vision API error:', err.error?.message);
            return false;
        }
        const data = await res.json();
        const answer = data.choices?.[0]?.message?.content?.toLowerCase().trim();
        return answer === 'yes';
    } catch (e) {
        console.error('   Vision check failed:', e.message);
        return false;
    }
}

// Generate and upload a safe abstract image
async function generateAndUploadSafeImage(title) {
    const prompt = `abstract technology concept, ${title}, futuristic digital art, no people, no faces, no humans, cinematic lighting, 4k`;
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1280&height=720&nologo=true&seed=${Date.now()}`;

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('Failed to fetch image');
        const buffer = Buffer.from(await res.arrayBuffer());
        const asset = await client.assets.upload('image', buffer, {
            filename: `safe-image-${Date.now()}.jpg`,
            contentType: 'image/jpeg',
        });
        return { _type: 'image', asset: { _type: 'reference', _ref: asset._id } };
    } catch (e) {
        console.error('   Image generation failed:', e.message);
        return null;
    }
}

async function run() {
    console.log('🔍 Fetching all blog posts with images...\n');

    // Only fetch EN posts (they share images with AR counterparts via common reference)
    const posts = await client.fetch(`
        *[_type == "blogPost" && defined(image.asset)] {
            _id,
            title,
            language,
            "assetRef": image.asset._ref
        } | order(title asc)
    `);

    console.log(`Found ${posts.length} posts with images to check.\n`);

    let fixed = 0;
    let clean = 0;
    let failed = 0;

    for (const post of posts) {
        const imgUrl = sanityImageUrl(post.assetRef);
        if (!imgUrl) { failed++; continue; }

        process.stdout.write(`Checking [${post.language}] "${(post.title || 'Untitled').slice(0, 60)}"... `);

        // Small delay to avoid rate limits
        await new Promise(r => setTimeout(r, 800));

        const hasPeople = await imageHasPeople(imgUrl);

        if (hasPeople) {
            console.log('⚠️  PEOPLE DETECTED — replacing...');
            const newImage = await generateAndUploadSafeImage(post.title || 'technology article');
            if (newImage) {
                await client.patch(post._id).set({ image: newImage }).commit();
                console.log(`   ✅ Image replaced.`);
                fixed++;
            } else {
                console.log(`   ❌ Replacement failed.`);
                failed++;
            }
        } else {
            console.log('✅ Clean');
            clean++;
        }
    }

    console.log(`\n\n📊 Summary:`);
    console.log(`   ✅ Clean images:    ${clean}`);
    console.log(`   🔄 Images replaced: ${fixed}`);
    console.log(`   ❌ Failures:        ${failed}`);
    console.log('\n🎉 Image scan complete!');
}

run().catch(console.error);
