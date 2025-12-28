# Deployment Guide

This guide will help you deploy your Apparel Sustainability Game to production using GitHub and Vercel.

## Prerequisites

- A GitHub account
- A Vercel account (sign up at https://vercel.com)
- Your Supabase project URL and API keys

## Step 1: Prepare Your Project

### 1.1 Update .gitignore

Make sure your `.gitignore` includes:
- `node_modules/`
- `.env*` (all environment files)
- `.next/`
- `.DS_Store`
- Build artifacts

### 1.2 Remove Hardcoded Credentials

⚠️ **IMPORTANT**: Before pushing to GitHub, remove any hardcoded Supabase credentials from your code. These should only be in environment variables.

## Step 2: Initialize Git Repository

```bash
# Initialize git (if not already done)
git init

# Add all files
git add .

# Create initial commit
git commit -m "Initial commit: Apparel Sustainability Game"
```

## Step 3: Create GitHub Repository

1. Go to https://github.com/new
2. Create a new repository (e.g., `sustainable-apparel-game`)
3. **DO NOT** initialize with README, .gitignore, or license (we already have these)
4. Copy the repository URL

## Step 4: Push to GitHub

```bash
# Add GitHub remote (replace with your repository URL)
git remote add origin https://github.com/YOUR_USERNAME/sustainable-apparel-game.git

# Push to GitHub
git branch -M main
git push -u origin main
```

## Step 5: Deploy to Vercel

### 5.1 Connect GitHub to Vercel

1. Go to https://vercel.com/new
2. Click "Import Project"
3. Select "Import Git Repository"
4. Authorize Vercel to access your GitHub account
5. Select your `sustainable-apparel-game` repository
6. Click "Import"

### 5.2 Configure Environment Variables

In the Vercel project settings, add these environment variables:

**Required Environment Variables:**
- `NEXT_PUBLIC_SUPABASE_URL` - Your Supabase project URL (e.g., `https://xxxxx.supabase.co`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` - Your Supabase anonymous/publishable key

**How to find your Supabase credentials:**
1. Go to your Supabase project dashboard
2. Click on "Settings" → "API"
3. Copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon/public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY`

### 5.3 Configure Build Settings

Vercel should auto-detect Next.js, but verify:
- **Framework Preset**: Next.js
- **Build Command**: `npm run build` (or `next build`)
- **Output Directory**: `.next` (auto-detected)
- **Install Command**: `npm install`

### 5.4 Deploy

1. Click "Deploy"
2. Wait for the build to complete
3. Your app will be live at `https://your-project-name.vercel.app`

## Step 6: Post-Deployment Checklist

- [ ] Test all pages load correctly
- [ ] Verify Supabase connection works
- [ ] Test team registration/login
- [ ] Test admin functions
- [ ] Test game flow (rounds, orders, etc.)
- [ ] Check mobile responsiveness
- [ ] Verify environment variables are set correctly

## Step 7: Custom Domain (Optional)

1. Go to your Vercel project settings
2. Click "Domains"
3. Add your custom domain
4. Follow DNS configuration instructions

## Troubleshooting

### Build Fails
- Check build logs in Vercel dashboard
- Ensure all dependencies are in `package.json`
- Verify Node.js version compatibility

### Environment Variables Not Working
- Make sure variable names match exactly (case-sensitive)
- Redeploy after adding/changing environment variables
- Check Vercel logs for errors

### Supabase Connection Issues
- Verify your Supabase project is active
- Check API keys are correct
- Ensure Row Level Security (RLS) policies allow public access where needed
- Check Supabase logs for errors

## Security Notes

- Never commit `.env` files to Git
- Use Vercel's environment variables for secrets
- Regularly rotate API keys
- Review Supabase RLS policies for production

## Updating Your Deployment

After making changes:

```bash
# Make your changes
git add .
git commit -m "Description of changes"
git push origin main
```

Vercel will automatically detect the push and redeploy your application.

