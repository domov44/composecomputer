"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import type HeroModel from "../../block/HeroModel";
import { PLACES } from "./places";
import styles from "./Worlds.module.css";

type Player = Awaited<ReturnType<typeof import("./engine").build>>;

export default function Worlds({model, modelAlt, description, primaryLink, secondaryLink}: ComponentProps<typeof HeroModel>) {
  const src = model?.node?.mediaItemUrl;
  const hero = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const veil = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const player = useRef<Player>(undefined);
  const [place, setPlace] = useState(PLACES[0]);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const readHash = () => setPlace(PLACES.find(p=>p.id === location.hash.slice(1)) ?? PLACES[0]);
    const keydown = (event: KeyboardEvent) => {
      if(event.altKey || event.ctrlKey || event.metaKey) return;
      const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if(!delta) return;
      event.preventDefault();
      const index = PLACES.findIndex(p=>p.id === location.hash.slice(1));
      const next = PLACES[(Math.max(0,index)+delta+PLACES.length)%PLACES.length];
      select(next);
      if(list.current?.contains(document.activeElement)) {
        list.current.querySelector<HTMLButtonElement>(`[data-id="${next.id}"]`)?.focus({preventScroll:true});
      }
    };
    readHash();
    try { setPaused(localStorage.getItem("monument-paused") === "true"); } catch {}
    window.addEventListener("hashchange", readHash);
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("hashchange", readHash);
      window.removeEventListener("keydown", keydown);
    };
  },[]);

  function select(next: typeof place) {
    history.replaceState(history.state,"","#"+next.id);
    setPlace(next);
  }

  useEffect(()=>{
    if(!src) return;
    const controller = new AbortController();
    const {signal} = controller;
    const onError = (error:unknown)=>{
      if(signal.aborted)return;
      console.error("Monument:",error);
      setStatus("error");
      controller.abort();
    };
    import("./engine").then(async ({build})=>{
      if(signal.aborted)return;
      const scene = await build({canvas:canvas.current, veil:veil.current, hero:hero.current, list:list.current,
        src:`/api/wordpress-media?url=${encodeURIComponent(src)}`,signal,initial:PLACES[0],paused:false,onError});
      if(!signal.aborted){
        player.current=scene;
        setStatus("ready");
      }
    }).catch(onError);
    return ()=>{controller.abort();player.current=undefined;};
  },[src]);

  useEffect(()=>{
    player.current?.enter(place);
    const row = list.current;
    const item = row?.querySelector<HTMLButtonElement>(`[data-id="${place.id}"]`);
    if(row && item) row.scrollTo({left:item.offsetLeft - row.offsetLeft - (row.clientWidth-item.clientWidth)/2});
  },[place,status]);
  useEffect(()=>{player.current?.setPaused(paused);},[paused,status]);

  return <div className={styles.root} data-calm={paused || undefined}>
    <section className={styles.hero} ref={hero} data-s={place.id}>
      <canvas ref={canvas} className={styles.scene} aria-label={modelAlt || "3D monument"} />
      <div className={styles.copy}>
        <h1 className={styles.title}>{place.title}</h1>
        {description && <p className={styles.desc} data-description>{description}</p>}
        <div className={styles.acts}>
          {[primaryLink, secondaryLink].map((link,i)=>link?.url && (
            <Link key={i} href={link.url} target={link.target || undefined}
              rel={link.target === "_blank" ? "noopener noreferrer" : undefined}>{link.title || link.url}</Link>
          ))}
        </div>
      </div>
      <canvas className={styles.veil} aria-hidden="true" ref={veil}/>
      {status!=="ready" && <p className={styles.err} role="status">{status==="loading"?"Loading landscape…":"3D unavailable. Check hardware acceleration and reload."}</p>}
    </section>
    <nav className={styles.bar} aria-label="Choose a landscape">
      <div className={styles.list} ref={list}>
        {PLACES.map(p=><button key={p.id} data-id={p.id} aria-pressed={p===place} onClick={()=>select(p)}>
          <canvas width={240} height={100} aria-hidden="true"/>{p.name}
        </button>)}
      </div>
      <p className={styles.tip}>Move the sun with your pointer. Dip below the horizon for night.</p>
      <button className={styles.move} aria-pressed={paused} onClick={()=>{
        setPaused(!paused);
        try{localStorage.setItem("monument-paused",String(!paused));}catch{}
      }}>{paused?"Resume":"Pause"}</button>
    </nav>
  </div>;
}
