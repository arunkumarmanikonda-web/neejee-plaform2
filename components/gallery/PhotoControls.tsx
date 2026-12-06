'use client';

import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

export function PhotoControls({ name, step, playback }: {
  name: string;
  step: (distance: number) => void;
  playback: { controls: boolean; paused: boolean; toggle: () => void };
}) {
  return <div className="photo-controls" role="group" aria-label={name+' slideshow controls'}>
    <button type="button" aria-label={'Previous photo of '+name} onClick={()=>step(-1)}><ChevronLeft size={19}/></button>
    {playback.controls && <button type="button" data-playback="" aria-label={(playback.paused?'Play':'Pause')+' photos of '+name} onClick={playback.toggle}>
      {playback.paused?<Play size={16}/>:<Pause size={16}/>}
    </button>}
    <button type="button" aria-label={'Next photo of '+name} onClick={()=>step(1)}><ChevronRight size={19}/></button>
  </div>;
}
