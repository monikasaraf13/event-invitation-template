import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webhookSecret, validWebhook } from '../src/lib/telegram';
import { POST } from '../src/app/api/telegram/webhook/route';
test('webhook requires the secret derived from the current bot token', () => {
  assert.equal(validWebhook(null, 'test-token'), false);
  assert.equal(validWebhook('wrong', 'test-token'), false);
  assert.equal(validWebhook(webhookSecret('old-token'), 'test-token'), false);
  assert.equal(validWebhook(webhookSecret('test-token'), 'test-token'), true);
});
test('start replies only to authenticated private chat; failures request retry', async () => {
  const oldToken = process.env.TELEGRAM_BOT_TOKEN;
  const oldFetch = global.fetch;
  process.env.TELEGRAM_BOT_TOKEN = 'test-token';
  let calls = 0;
  global.fetch = async (_url, init) => {
    calls++;
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.chat_id, 123);
    assert.match(payload.text, /123/);
    return Response.json({ok: true, result: {message_id: 1}});
  };
  const request = (type = 'private', auth = true) => new Request('https://example.com/api/telegram/webhook', {
    method: 'POST', headers: auth ? {'x-telegram-bot-api-secret-token': webhookSecret('test-token')} : {},
    body: JSON.stringify({message: {chat: {id: 123, type}, from: {id:123}, text:'/start'}}),
  });
  try {
    assert.equal((await POST(request('private', false))).status, 403);
    assert.equal((await POST(request('group'))).status, 200);
    assert.equal(calls, 0);
    assert.equal((await POST(request())).status, 200);
    assert.equal(calls, 1);
    global.fetch = async () => Response.json({ok: false}, {status: 401});
    assert.equal((await POST(request())).status, 503);
  } finally {
    global.fetch = oldFetch;
    if (oldToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = oldToken;
  }
});

import { handleCallback, isOrganizer, parseDecision, registrationCard } from '../src/lib/telegram-admin';
import { makeRegistration } from '../src/lib/repository';
test('organizer authorization and callbacks cannot be forged with username or another chat', async () => {
  const old = process.env.TELEGRAM_ADMIN_CHAT_ID;
  process.env.TELEGRAM_ADMIN_CHAT_ID = '123456789';
  try {
    assert.equal(isOrganizer(123456789,123456789,'private'),true);
    assert.equal(isOrganizer(99,123456789,'private'),false);
    assert.equal(isOrganizer(123456789,99,'private'),false);
    assert.equal(isOrganizer(123456789,123456789,'group'),false);
    assert.equal(isOrganizer('123456789',123456789,'private'),false);
    assert.equal(parseDecision('approve:bad-id'),null);
    let calls=0;
    await handleCallback('test', {id:'q',from:{id:99},message:{chat:{id:123456789,type:'private'}},data:'approve:00000000-0000-4000-8000-000000000001'}, {
      deliver:async()=>{throw Error('Unauthorized email');},
      decide:async()=>{throw Error('Unauthorized database mutation');},
      get:async()=>{throw Error('Unauthorized database read');},
      call:async(_token, method)=>{assert.equal(method,'answerCallbackQuery');calls++;},
    });
    assert.equal(calls,1);
  } finally { if(old===undefined) delete process.env.TELEGRAM_ADMIN_CHAT_ID; else process.env.TELEGRAM_ADMIN_CHAT_ID=old; }
});
test('repeated or conflicting decisions display durable status and remove buttons', async () => {
  const old = process.env.TELEGRAM_ADMIN_CHAT_ID;
  process.env.TELEGRAM_ADMIN_CHAT_ID='123456789';
  const {registration:r}=makeRegistration({firstName:'<b>Test</b>',lastName:'Guest',company:'Agency',jobTitle:'Director',email:'test@example.com',phone:'+998901234567',telegramUsername:'',interests:[],consent:true});
  let status='pending';
  let changes=0;
  let deliveries=0;
  const edited: Record<string, any>[]=[];
  const deps={
    deliver:async()=>{deliveries++;},
    decide:async(_id:string, decision:'approved'|'rejected')=>{if(status!=='pending')return false;status=decision;changes++;return true;},
    get:async()=>({data:r,status}),
    call:async(_token:string,method:string,body:object)=>{if(method==='editMessageText')edited.push(body);},
  };
  try {
    for(const action of ['approve','approve','reject']) await handleCallback('test',{id:'q',from:{id:123456789},message:{message_id:5,chat:{id:123456789,type:'private'}},data:`${action}:${r.id}`},deps);
    assert.equal(changes,1);
    assert.equal(deliveries,1);
    assert.equal(status,'approved');
    assert.equal(edited.length,3);
    for(const card of edited){assert.equal(card.reply_markup.inline_keyboard[0][0].callback_data,`email:${r.id}`);assert.match(card.text,/Подтверждена/);assert.equal(card.parse_mode,undefined);}
    const card=registrationCard(r);
    assert.ok(Buffer.byteLength(card.reply_markup.inline_keyboard[0][0].callback_data)<=64);
    assert.match(card.text,/email-приглашение/);
  } finally { if(old===undefined) delete process.env.TELEGRAM_ADMIN_CHAT_ID; else process.env.TELEGRAM_ADMIN_CHAT_ID=old; }
});
