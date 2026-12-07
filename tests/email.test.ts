import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { invitation, sendInvitation } from '../src/lib/email';
test('invitation escapes guest names and includes the confirmed venue and map',()=>{
 const mail=invitation('<img src=x onerror=alert(1)>');
 assert.ok(!mail.html.includes('<img'));
 assert.match(mail.html,/&lt;img/);
 assert.match(mail.text,/15 мая 2027/);
 assert.match(mail.text,/Название площадки/);
 assert.ok(mail.html.includes('https://maps.google.com/'));
});
test('SMTP uses TLS and only configured sender; rejection is not success',async()=>{
 const original=nodemailer.createTransport;
 const user=process.env.SMTP_USER,pass=process.env.SMTP_PASSWORD;
 process.env.SMTP_USER='events@example.com';process.env.SMTP_PASSWORD='abcd efgh ijkl mnop';
 let closed=0;
 nodemailer.createTransport=((options:any)=>{
   assert.equal(options.host,'smtp.gmail.com');assert.equal(options.secure,true);assert.equal(options.port,465);
   assert.equal(options.auth.pass,'abcdefghijklmnop');assert.equal(options.debug,false);
   return {sendMail:async(data:any)=>{assert.equal(data.from.address,process.env.SMTP_USER);assert.equal(data.to,'guest@example.com');return {accepted:[]};},close:()=>{closed++;}};
 }) as typeof nodemailer.createTransport;
 try {await assert.rejects(()=>sendInvitation('guest@example.com','Guest','test'));assert.equal(closed,1);}
 finally {nodemailer.createTransport=original; if(user===undefined)delete process.env.SMTP_USER;else process.env.SMTP_USER=user;if(pass===undefined)delete process.env.SMTP_PASSWORD;else process.env.SMTP_PASSWORD=pass;}
});
