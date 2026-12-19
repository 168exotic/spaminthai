#!/usr/bin/env node
/** Google Play install referrer added by functions/site-chrome.js (page group only, no phone numbers). */
import { installCampaignOf, withInstallReferrer } from '../functions/site-chrome.js';

const PLAY = 'https://play.google.com/store/apps/details?id=com.jarvis.callblocker';
let passed = 0, failed = 0;
const check = (l, c, d = '') => { if (c) { console.log('  ok  - ' + l); passed++; } else { console.error('  FAIL - ' + l + (d ? ' (' + d + ')' : '')); failed++; } };

console.log('== install referrer ==');
check('home', installCampaignOf('/') === 'home');
check('number page is a group, not the number', installCampaignOf('/check/0812345678') === 'number_page');
check('check', installCampaignOf('/check') === 'check');
check('blog article', installCampaignOf('/blog/fake-bank-sms') === 'blog');
check('news listing page', installCampaignOf('/news-3') === 'news');
check('province page', installCampaignOf('/phuket') === 'page');

const out = withInstallReferrer(PLAY, '/check/0812345678');
check('still a Google Play link for the same app', out.startsWith(PLAY + '&referrer='));
check('referrer is url-encoded', out.endsWith(encodeURIComponent('utm_source=spaminthai.com&utm_medium=website&utm_campaign=number_page')), out);
check('no phone number in the link', !/\d{6,}/.test(out.replace(PLAY, '')), out);
check('existing referrer kept', withInstallReferrer(PLAY + '&referrer=utm_source%3Dtelegram', '/') === PLAY + '&referrer=utm_source%3Dtelegram');
check('other links untouched', withInstallReferrer('https://t.me/spaminthaich', '/') === 'https://t.me/spaminthaich');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
