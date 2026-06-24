import { NextResponse } from 'next/server';
import { syncLatestNews } from '@/services/auto-post';

// This allows the route to run for up to 60 seconds (useful for AI processing multiple items)
export const maxDuration = 60;

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const lang = searchParams.get('lang') || 'en';

    // Optional: Simple security check if you want to protect this endpoint
    // const secret = searchParams.get('secret');
    // if (secret !== process.env.SYNC_SECRET) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        console.log(`API Triggered: Syncing news for ${lang}...`);
        const newPosts = await syncLatestNews(lang);

        return NextResponse.json({
            success: true,
            count: newPosts.length,
            createdPosts: newPosts.map((p: any) => p.title),
            message: newPosts.length > 0
                ? `Successfully synced ${newPosts.length} posts.`
                : "No new posts found or all already exist."
        });
    } catch (error: any) {
        console.error('Sync Error:', error);
        return NextResponse.json({
            success: false,
            error: error.message
        }, { status: 500 });
    }
}
