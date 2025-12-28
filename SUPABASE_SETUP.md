# Supabase Setup Instructions

## Getting Your Supabase Credentials

1. **Go to your Supabase Dashboard**
   - Visit: https://app.supabase.com
   - Sign in to your account

2. **Select or Create a Project**
   - If you don't have a project, create a new one
   - If you have a project, select it from the dashboard

3. **Get Your API Credentials**
   - Click on **Settings** (gear icon) in the left sidebar
   - Click on **API** in the settings menu
   - You'll see:
     - **Project URL** - Copy this (e.g., `https://xxxxx.supabase.co`)
     - **anon/public key** - Copy this (starts with `eyJ...`)

4. **Update Your .env.local File**
   - Open `.env.local` in your project root
   - Update the values:
     ```
     NEXT_PUBLIC_SUPABASE_URL=your_project_url_here
     NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here
     ```

5. **Restart Your Development Server**
   - Stop your Next.js server (Ctrl+C)
   - Run `npm run dev` again
   - Environment variables are loaded on server start

## Running the Database Schema

After setting up your credentials:

1. Go to **SQL Editor** in your Supabase dashboard
2. Click **New Query**
3. Copy the entire contents of `lib/db-schema.sql`
4. Paste it into the SQL Editor
5. Click **Run** to execute
6. Verify tables were created in the **Table Editor**

## Troubleshooting

**"Invalid API key" error:**
- Make sure you copied the **anon/public** key, not the service_role key
- Ensure there are no extra spaces or quotes in your .env.local file
- Restart your dev server after updating .env.local

**"Table does not exist" error:**
- Run the SQL schema from `lib/db-schema.sql` in Supabase SQL Editor
- Check that all tables were created successfully

