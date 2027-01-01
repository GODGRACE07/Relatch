import { useEffect, useRef } from "react";
import * as THREE from "three";

export default function ChainScene() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = host.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
        failIfMajorPerformanceCaveat: true,
      });
    } catch {
      return;
    }

    const width = Math.max(container.clientWidth, 180);
    const height = Math.max(container.clientHeight, 160);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = "chain-canvas";
    renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 0, 6.4);

    const ambient = new THREE.AmbientLight(0xc6d2e4, 1.05);
    const keyLight = new THREE.DirectionalLight(0xffe0ac, 3.1);
    keyLight.position.set(-3.5, 4, 5);
    const rimLight = new THREE.PointLight(0x8aa9d5, 2.3, 16);
    rimLight.position.set(3, -1.5, 3);
    const warmLight = new THREE.PointLight(0xd7a75b, 1.6, 14);
    warmLight.position.set(-2.5, -2.2, 2);
    scene.add(ambient, keyLight, rimLight, warmLight);

    const chain = new THREE.Group();
    chain.rotation.set(-0.16, -0.24, -0.08);
    scene.add(chain);

    const geometry = new THREE.TorusGeometry(0.92, 0.19, 28, 96);
    const silver = new THREE.MeshStandardMaterial({
      color: 0xcbd4e1,
      metalness: 0.92,
      roughness: 0.22,
    });
    const amber = new THREE.MeshStandardMaterial({
      color: 0xd5a65f,
      metalness: 0.88,
      roughness: 0.24,
    });
    const linkA = new THREE.Mesh(geometry, silver);
    const linkB = new THREE.Mesh(geometry, amber);
    linkA.position.x = -0.58;
    linkA.rotation.set(0.22, 0.62, 0.16);
    linkB.position.x = 0.58;
    linkB.rotation.set(1.12, 1.42, -0.2);
    chain.add(linkA, linkB);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let animationFrame = 0;
    const render = () => renderer.render(scene, camera);
    const animate = () => {
      animationFrame = window.requestAnimationFrame(animate);
      frame += 0.003;
      chain.rotation.y = -0.24 + Math.sin(frame * 0.55) * 0.13;
      chain.rotation.z = -0.08 + Math.sin(frame * 0.38) * 0.045;
      linkA.rotation.x = 0.22 + Math.sin(frame * 0.7) * 0.055;
      linkB.rotation.x = 1.12 - Math.sin(frame * 0.7) * 0.055;
      render();
    };

    const resize = () => {
      const nextWidth = Math.max(container.clientWidth, 180);
      const nextHeight = Math.max(container.clientHeight, 160);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight, false);
      render();
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    window.addEventListener("resize", resize);

    if (reduceMotion) render();
    else animate();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      geometry.dispose();
      silver.dispose();
      amber.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="hero-ornament chain-scene" ref={host} aria-hidden="true">
      <div className="chain-fallback">
        <div className="orbit orbit-one" />
        <div className="orbit orbit-two" />
        <div className="orbit-core" />
        <div className="orbit-node node-a" />
        <div className="orbit-node node-b" />
        <div className="orbit-node node-c" />
      </div>
    </div>
  );
}
