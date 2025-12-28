const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function seedData() {
  try {
    // 1. Upload Investments
    const investmentsPath = path.join(process.cwd(), 'data', 'investments.json');
    const investmentsData = JSON.parse(fs.readFileSync(investmentsPath, 'utf8'));
    
    console.log(`Uploading ${investmentsData.length} investments...`);
    const { error: invError } = await supabase.from('investments').upsert(investmentsData);
    if (invError) throw invError;
    console.log('✅ Investments uploaded.');

    // 2. Upload Orders
    const ordersPath = path.join(process.cwd(), 'data', 'orders.json');
    const ordersData = JSON.parse(fs.readFileSync(ordersPath, 'utf8'));

    console.log(`Uploading ${ordersData.length} orders...`);
    const { error: ordError } = await supabase.from('orders').upsert(ordersData);
    if (ordError) throw ordError;
    console.log('✅ Orders uploaded.');

  } catch (error) {
    console.error('❌ Error seeding data:', error);
  }
}

seedData();