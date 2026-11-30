import dns from 'node:dns/promises';
import { config } from './config.js';
import { getCurrentYear } from './scheduleApi.js';
import { callTelegram } from './telegram.js';

async function main() {
  const tgUrl = new URL(config.telegramApiBase);
  console.log('1. Telegram API base:', config.telegramApiBase);
  if (config.telegramConnectIp) {
    console.log('   Using TELEGRAM_CONNECT_IP:', config.telegramConnectIp);
  } else {
    try {
      const addrs = await dns.lookup(tgUrl.hostname, { all: true });
      console.log(
        '   DNS:',
        addrs.map((a) => `${a.address} (IPv${a.family})`).join(', ')
      );
    } catch (err) {
      console.log('   DNS error:', err.message);
    }
  }

  console.log('2. Testing Telegram getMe...');
  const me = await callTelegram('getMe');
  console.log(`   OK: @${me.username} (id: ${me.id})`);

  console.log('3. Testing schedule API...');
  const year = await getCurrentYear();
  console.log('   OK, current year:', year);
}

main().catch((err) => {
  console.error('Check failed:', err.message);
  process.exit(1);
});
