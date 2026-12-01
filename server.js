
const express=require('express');
const http=require('http');
const {Server}=require('socket.io');
const app=express();
const server=http.createServer(app);
const io=new Server(server,{cors:{origin:'*'}});
const rooms=new Map();

app.get('/',(req,res)=>res.send('Minecraft Dünyam Online çalışıyor!'));

function makeMobs(){
 return [
  {id:'cow1',type:'cow',x:7,y:.5,z:5,health:10,yaw:0},
  {id:'cow2',type:'cow',x:-8,y:.5,z:9,health:10,yaw:1},
  {id:'sheep1',type:'sheep',x:10,y:.5,z:-8,health:8,yaw:2},
  {id:'sheep2',type:'sheep',x:-10,y:.5,z:-9,health:8,yaw:0},
  {id:'zombie1',type:'zombie',x:5,y:.5,z:-12,health:20,yaw:0}
 ];
}

function visibleToSomeone(room,mob){
 for(const p of room.players.values()){
  if(room.visible.get(p.id)?.has(mob.id))return true;
 }
 return false;
}

function tickRoom(room){
 const now=Date.now();
 for(const mob of room.mobs.values()){
  if(mob.health<=0||!visibleToSomeone(room,mob))continue;
  mob.nextMove??=now+1000;
  if(now<mob.nextMove)continue;
  mob.nextMove=now+(mob.type==='zombie'?350:1200);

  if(mob.type==='zombie'){
   let nearest=null,best=12;
   for(const p of room.players.values()){
    const d=Math.hypot(p.x-mob.x,p.z-mob.z);
    if(d<best){best=d;nearest=p}
   }
   if(nearest){
    mob.yaw=Math.atan2(nearest.x-mob.x,nearest.z-mob.z);
    if(best>1.3){
     mob.x+=Math.sin(mob.yaw)*.22;
     mob.z+=Math.cos(mob.yaw)*.22;
    }
   }
  }else{
   if(Math.random()<.35)mob.yaw+=(Math.random()-.5)*2;
   mob.x+=Math.sin(mob.yaw)*.12;
   mob.z+=Math.cos(mob.yaw)*.12;
  }
  mob.x=Math.max(-15,Math.min(15,mob.x));
  mob.z=Math.max(-15,Math.min(15,mob.z));
 }
}

io.on('connection',socket=>{
 socket.on('joinRoom',d=>{
  const code=String(d.room||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);
  if(!code)return;

  if(socket.data.room){
   const old=rooms.get(socket.data.room);
   if(old){
    old.players.delete(socket.id);
    old.visible.delete(socket.id);
    socket.to(socket.data.room).emit('playerLeft',{id:socket.id});
   }
   socket.leave(socket.data.room);
  }

  if(!rooms.has(code)){
   rooms.set(code,{
    players:new Map(),
    blocks:new Map(),
    mobs:new Map(makeMobs().map(m=>[m.id,m])),
    visible:new Map()
   });
  }

  const r=rooms.get(code);
  socket.join(code);
  socket.data.room=code;

  const p={
   id:socket.id,
   name:String(d.name||'Oyuncu').replace(/[<>]/g,'').slice(0,16),
   x:Number(d.x)||0,
   y:Number(d.y)||.52,
   z:Number(d.z)||0,
   yaw:Number(d.yaw)||0,
   pitch:Number(d.pitch)||0,
   sneaking:false
  };

  r.players.set(socket.id,p);
  r.visible.set(socket.id,new Set());

  socket.emit('joined',{
   room:code,
   players:[...r.players.values()].filter(v=>v.id!==socket.id),
   world:[...r.blocks.values()],
   mobs:[...r.mobs.values()]
  });

  socket.to(code).emit('playerJoined',p);
 });

 socket.on('playerMove',d=>{
  const r=rooms.get(socket.data.room);
  const p=r?.players.get(socket.id);
  if(!p||!d)return;

  for(const k of ['x','y','z','yaw','pitch']){
   if(Number.isFinite(Number(d[k])))p[k]=Math.max(-100,Math.min(100,Number(d[k])));
  }

  p.sneaking=!!d.sneaking;
  socket.to(socket.data.room).emit('playerMoved',p);
 });

 socket.on('mobVisibility',ids=>{
  const r=rooms.get(socket.data.room);
  if(!r||!Array.isArray(ids))return;
  const allowed=new Set();
  for(const id of ids){
   if(r.mobs.has(id))allowed.add(id);
  }
  r.visible.set(socket.id,allowed);
 });

 socket.on('mobHit',d=>{
  const r=rooms.get(socket.data.room);
  const mob=r?.mobs.get(String(d?.id||''));
  if(!r||!mob||mob.health<=0)return;

  mob.health=Math.max(0,mob.health-2);
  if(mob.health===0){
   r.mobs.delete(mob.id);
  }
  io.to(socket.data.room).emit('mobChanged',mob);
 });

 socket.on('blockChange',d=>{
  const r=rooms.get(socket.data.room);
  if(!r||!d)return;

  const x=Math.floor(Number(d.x));
  const y=Math.floor(Number(d.y));
  const z=Math.floor(Number(d.z));
  const type=String(d.type);

  if(![x,y,z].every(Number.isFinite)||
     Math.abs(x)>100||Math.abs(y)>100||Math.abs(z)>100||
     !['grass','dirt','stone','wood','leaves','planks',
       'crafting_table','furnace','coal_ore','iron_ore',
       'gold_ore','diamond_ore'].includes(type))return;

  const b={x,y,z,type};
  r.blocks.set(`${x},${y},${z}`,b);
  io.to(socket.data.room).emit('blockChanged',b);
 });

 socket.on('blockRemove',d=>{
  const r=rooms.get(socket.data.room);
  if(!r||!d)return;

  const x=Math.floor(Number(d.x));
  const y=Math.floor(Number(d.y));
  const z=Math.floor(Number(d.z));

  if(![x,y,z].every(Number.isFinite)||
     Math.abs(x)>100||Math.abs(y)>100||Math.abs(z)>100||y<=-14)return;

  const b={x,y,z,type:'air'};
  r.blocks.set(`${x},${y},${z}`,b);
  io.to(socket.data.room).emit('blockRemoved',b);
 });

 socket.on('disconnect',()=>{
  const r=rooms.get(socket.data.room);
  if(r){
   r.players.delete(socket.id);
   r.visible.delete(socket.id);
   socket.to(socket.data.room).emit('playerLeft',{id:socket.id});
  }
 });
});

setInterval(()=>{
 for(const r of rooms.values()){
  tickRoom(r);
  io.to([...r.players.keys()]).emit('mobsUpdate',[...r.mobs.values()]);
 }
},250);

server.listen(process.env.PORT||3000,'0.0.0.0',()=>{
 console.log('Minecraft Dünyam Online hazır');
});
       
