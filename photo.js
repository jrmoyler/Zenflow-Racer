// A paused race owns a single camera. Borrow its transform, never step the simulation,
// and restore the exact pose on exit (including a partially banked countdown).
globalThis.PhotoRig=(()=>{
  const panel=document.getElementById('photo-studio'), pausePanel=document.getElementById('pause');
  const status=panel.querySelector('output'), trigger=document.getElementById('aaa-photo');
  let savedView,drag,angle,elevation,radius,scheduled=false;
  function restore(){
    camera.position.copy(savedView.position);camera.up.copy(savedView.up);
    camera.quaternion.copy(savedView.quaternion);camera.fov=savedView.fov;
    camera.updateProjectionMatrix();
  }
  function compose(){
    if(!savedView)return;
    const player=game.player,u=kartRenderU(player);
    const up=trackUp(u,new THREE.Vector3()),forward=trackTan(u,new THREE.Vector3());
    const focus=player.mesh.position.clone().addScaledVector(up,1.18);
    const offset=forward.applyAxisAngle(up,angle).multiplyScalar(-radius*Math.cos(elevation));
    camera.position.copy(focus).add(offset).addScaledVector(up,radius*Math.sin(elevation));
    camera.up.copy(up);camera.lookAt(focus);camera.fov=innerWidth<innerHeight?58:46;
    camera.updateProjectionMatrix();renderRaceScene();
  }
  function move(x=0,y=0,z=0){
    angle+=x;elevation=clamp(elevation+y,.035,1.35);radius=clamp(radius+z,4,14);
    if(!scheduled){
      scheduled=true;
      requestAnimationFrame(()=>{scheduled=false;compose();});
    }
  }
  function reset(){angle=2.55;elevation=.23;radius=innerWidth<innerHeight?9:6.6;move();}
  function close(){
    if(!savedView)return;
    restore();savedView=null;drag=null;
    panel.close();document.body.classList.remove('aaa-photo-on');
    pausePanel.classList.remove('hidden');renderRaceScene();trigger.focus();
  }
  trigger.onclick=()=>{
    if(game.state!=='paused'||!game.player||savedView)return;
    savedView=camera.clone();status.textContent='Drag or use the arrow keys to orbit';
    pausePanel.classList.add('hidden');document.body.classList.add('aaa-photo-on');
    panel.showModal();reset();
  };
  panel.addEventListener('cancel',e=>{e.preventDefault();close();});
  panel.addEventListener('pointerdown',e=>{
    if(e.target!==panel||drag)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};panel.setPointerCapture(e.pointerId);
  });
  panel.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    move((e.clientX-drag.x)*.009,(drag.y-e.clientY)*.006);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  panel.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)drag=null;});
  panel.addEventListener('wheel',e=>{e.preventDefault();move(0,0,Math.sign(e.deltaY)*.45);},{passive:false});
  panel.addEventListener('keydown',e=>{
    const steps={ArrowLeft:[-.09],ArrowRight:[.09],ArrowUp:[0,.06],ArrowDown:[0,-.06],'+':[0,0,-.45],'-':[0,0,.45]};
    if(steps[e.key]){e.preventDefault();move(...steps[e.key]);}
    if(e.key==='Escape'){e.preventDefault();close();}
    e.stopPropagation();
  });
  panel.querySelector('#photo-close').onclick=close;
  panel.querySelector('#photo-reset').onclick=reset;
  panel.querySelector('#photo-in').onclick=()=>move(0,0,-.7);
  panel.querySelector('#photo-out').onclick=()=>move(0,0,.7);
  panel.querySelector('#photo-save').onclick=()=>{
    const filename='ZenFlow-'+chosenMapId+'-'+Date.now()+'.png';
    const fail=()=>{status.textContent='Could not export this frame.';};
    try{
      compose(); // Read before the browser clears the WebGL drawing buffer.
      renderer.domElement.toBlob(blob=>{
        if(!blob){fail();return;}
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);link.download=filename;link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      },'image/png');
    }catch{fail();}
  };
  addEventListener('resize',()=>{if(savedView)move();});
  function pan(x,y,z){
    if(Math.abs(x)+Math.abs(y)>.18||z)move(x*.04,-y*.025,z*.12);
  }
  return {pan,get active(){return !!savedView;}};
})();
