import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db, createPlayerData } from '../database.js';
import { config } from '../config.js';

export const authRouter = Router();

function token(user) {
 return jwt.sign({ id:user.id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

authRouter.post('/register', async (req,res)=>{
 const username=String(req.body.username||'').trim();
 const password=String(req.body.password||'');
 const nickname=String(req.body.nickname||username).trim();
 if(username.length<3||password.length<6) return res.status(400).json({message:'账号或密码长度错误'});
 const exists=db.prepare('SELECT id FROM users WHERE username=?').get(username);
 if(exists) return res.status(409).json({message:'用户名已存在'});
 const hash=await bcrypt.hash(password, config.bcryptRounds);
 const result=db.prepare('INSERT INTO users(username,password_hash) VALUES(?,?)').run(username,hash);
 createPlayerData(result.lastInsertRowid,nickname);
 const user={id:Number(result.lastInsertRowid),username};
 res.json({token:token(user),user});
});

authRouter.post('/login', async(req,res)=>{
 const username=String(req.body.username||'').trim();
 const password=String(req.body.password||'');
 const user=db.prepare('SELECT * FROM users WHERE username=?').get(username);
 if(!user || !(await bcrypt.compare(password,user.password_hash))) return res.status(401).json({message:'账号或密码错误'});
 db.prepare('UPDATE users SET last_login=CURRENT_TIMESTAMP WHERE id=?').run(user.id);
 res.json({token:token(user),user:{id:user.id,username:user.username}});
});
