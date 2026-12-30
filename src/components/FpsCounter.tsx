import { memo, useState, useEffect } from "react";

export function useFps() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let id = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    // Counting asks for every frame and so keeps the page awake: count for a second, then rest for nine
    const tick = () => {
      frames++;
      const now = performance.now();
      if (now - last >= 1000) {
        setFps(Math.round(frames * 1000 / (now - last)));
        rest = setTimeout(count, 9000);
      } else id = requestAnimationFrame(tick);
    };
    const count = () => { frames = 0; last = performance.now(); id = requestAnimationFrame(tick); };
    count();
    return () => { cancelAnimationFrame(id); clearTimeout(rest); };
  }, []);
  return fps;
}

export const FpsCounter = memo(function FpsCounter() {
  const fps = useFps();
  return (
    <div
      className="absolute top-2 right-2 px-2 py-1 rounded-md bg-black/80 border border-white/[0.06] font-mono text-[10px] z-10"
      style={{ color: fps >= 50 ? "#4caf50" : fps >= 30 ? "#ffa726" : "#ef5350" }}
    >
      {fps} fps
    </div>
  );
});
