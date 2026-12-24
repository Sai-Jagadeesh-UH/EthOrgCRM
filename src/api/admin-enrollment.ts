import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { accounts, admin_enrollments } from '../drizzle/schema';
import { challengeCode, enqueueMail } from '../workflows/mail';
import { Hono } from 'hono/tiny';
import { json } from './typed-json';
import type { Env } from './sessions';
import { RECOVERY_CODE_SECONDS, type RecoveryMailer } from './email';
import { canonicalEmail, digest, token, validEmail } from './security';
import { withinLimit } from './rate-limit';
export const adminEmail = (email: string) => validEmail(email) && email.endsWith('@ethosailsolutions.org');
export function signupEnrollment(mailer?: RecoveryMailer, adminOnly=false) {
  return new Hono<Env>()
  .post('/start', json<{ email: string }>(), async c => {
    const data = await c.req.json<{email?:unknown}>().catch(()=>null);
    const email = canonicalEmail(typeof data?.email === 'string' ? data.email : '');
    if (adminOnly && !adminEmail(email)) return c.json({message:'This email is not eligible for administrator signup.'},403);
    const db=drizzle(c.env.DB!); const active=await db.select({id:accounts.id}).from(accounts).where(and(eq(accounts.email,email),eq(accounts.state,'active'))).get();
    if(active)return c.json({message:'You already have an account. Please log in.'},409);
    if (!adminEmail(email) && (!validEmail(email) || !await db.select({id:accounts.id}).from(accounts).where(and(eq(accounts.email,email),eq(accounts.state,'pending'),eq(accounts.role,'client'))).get())) {
      return c.json({message:'This email is not registered for signup.'},403);
    }
    const delivery=mailer??c.env.MAIL_QUEUE;if(!delivery)return c.json({message:'Email delivery is not connected yet. Please try again later.'},503);
    if(!await withinLimit(c.env.DB!,`admin-code:${email}`,1,60)||!await withinLimit(c.env.DB!,`admin-code-day:${email}`,10,86400))return c.json({message:'Please wait before requesting another code.'},429);
    const id=token(),code=await challengeCode(c.env.JWT_SECRET!,id);
    await db.batch([
      db.update(admin_enrollments).set({consumed:1}).where(eq(admin_enrollments.email,email)),
      db.insert(admin_enrollments).values({id,email,code_hash:await digest(`${id}:${code}`),expires_at:Math.floor(Date.now()/1000)+RECOVERY_CODE_SECONDS}),
    ]);
    try{const purpose=adminEmail(email)?'admin_signup':'client_signup'; await (mailer ? mailer.sendCode(email,code,purpose) : enqueueMail(c.env,{type:'verification',purpose,id}));}catch{await db.update(admin_enrollments).set({consumed:1}).where(eq(admin_enrollments.id,id));return c.json({message:'Unable to send the verification code. Please try again later.'},503);}
    return c.json({challengeId:id});
  })
  .post('/verify',json<{ challengeId: string; code: string }>(),async c=>{
    const data=await c.req.json<{challengeId?:unknown;code?:unknown}>().catch(()=>null);
    if(typeof data?.challengeId!=='string'||data.challengeId.length!==64||typeof data.code!=='string')return c.json({message:'Incorrect or expired code. Try again or request a new code.'},400);
    const db=drizzle(c.env.DB!),time=Math.floor(Date.now()/1000),id=data.challengeId;
    const attempt=await db.update(admin_enrollments).set({attempts:sql`${admin_enrollments.attempts}+1`})
      .where(and(eq(admin_enrollments.id,id),eq(admin_enrollments.consumed,0),eq(admin_enrollments.verified,0),lt(admin_enrollments.attempts,5),gt(admin_enrollments.expires_at,time)))
      .returning({code_hash:admin_enrollments.code_hash}).get();
    if(!attempt||attempt.code_hash!==await digest(`${id}:${data.code}`))return c.json({message:'Incorrect or expired code. Try again or request a new code.'},400);
    const signupToken=token();const result=await db.update(admin_enrollments).set({verified:1,token_hash:await digest(signupToken),expires_at:time+RECOVERY_CODE_SECONDS})
      .where(and(eq(admin_enrollments.id,id),eq(admin_enrollments.verified,0),eq(admin_enrollments.consumed,0),gt(admin_enrollments.expires_at,time)));
    if(result.meta.changes!==1)return c.json({message:'Incorrect or expired code. Try again or request a new code.'},400);
    return c.json({signupToken});
  });
}
