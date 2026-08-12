import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @ffmpeg-installer/ffmpeg gör dynamisk require() för att hitta rätt
  // plattformsbinär – bundlern kan inte statiskt analysera det, så paketet
  // måste köras som ett vanligt Node-external istället för att bunt(l)as.
  serverExternalPackages: ["@ffmpeg-installer/ffmpeg"],
};

export default nextConfig;
