"use client";

import { useEffect, useState } from "react";
import MatrixRain from "./MatrixRain";
import TesseractScene from "./TesseractScene";
import CustomCursor from "./CustomCursor";
import LorenzAttractor from "./LorenzAttractor";
import GravitationalLensing from "./GravitationalLensing";
import FluidBackground from "./FluidBackground";
import EntropySystem from "./EntropySystem";
import { useTheme } from "../ThemeProvider";

export default function GlobalEffectsWrapper() {
    const { effects, loadingProfile } = useTheme();
    const [reducedMotion, setReducedMotion] = useState(false);
    const [isTouchDevice, setIsTouchDevice] = useState(false);

    useEffect(() => {
        const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        const pointerQuery = window.matchMedia("(pointer: coarse)");

        const sync = () => {
            setReducedMotion(motionQuery.matches);
            setIsTouchDevice(pointerQuery.matches || window.innerWidth < 768);
        };

        sync();
        motionQuery.addEventListener("change", sync);
        pointerQuery.addEventListener("change", sync);
        window.addEventListener("resize", sync);

        return () => {
            motionQuery.removeEventListener("change", sync);
            pointerQuery.removeEventListener("change", sync);
            window.removeEventListener("resize", sync);
        };
    }, []);

    if (loadingProfile) return null;

    const allowHeavyCanvas = !reducedMotion && effects.enableAnimations;

    return (
        <>
            {allowHeavyCanvas && effects.showMatrix && (
                <MatrixRain color={effects.matrixColor} speed={effects.matrixSpeed} />
            )}
            {allowHeavyCanvas && (effects.showTesseract || effects.showGeodesicShell) && (
                <TesseractScene
                    tesseractScale={effects.tesseractScale}
                    geodesicScale={effects.geodesicScale}
                    showTesseract={effects.showTesseract}
                    showGeodesicShell={effects.showGeodesicShell}
                    tesseractSpeed={effects.tesseractSpeed}
                />
            )}
            {!reducedMotion && !isTouchDevice && effects.showCustomCursor && <CustomCursor />}

            {/* Universal Laws */}
            {allowHeavyCanvas && effects.showAttractor && <LorenzAttractor />}
            {allowHeavyCanvas && effects.enableLensing && <GravitationalLensing />}
            {allowHeavyCanvas && effects.fluidBackground && (
                <FluidBackground viscosity={effects.fluidViscosity} />
            )}
            {allowHeavyCanvas && effects.entropySystem && (
                <EntropySystem particles={isTouchDevice ? Math.min(effects.entropyParticles, 40) : effects.entropyParticles} />
            )}


            <style jsx global>{`
                :root {
                    --glass-opacity: ${effects.glassmorphism ? '0.1' : '0'};
                    --glass-blur: ${effects.glassmorphism ? '12px' : '0'};
                    
                    /* Quantum Substrate */
                    --quantum-blur: ${effects.quantumState ? '10px' : '0'};

                    /* Stellar Palette (O-Class Blue Overrides) */
                    ${effects.stellarPalette ? `
                        --admin-accent: #9bb0ff;
                        --admin-accent-glow: rgba(155, 176, 255, 0.4);
                        --accent-blue: #9bb0ff;
                    ` : ''}
                }

                ${effects.quantumState ? `
                    .quantum-substrate:not(:hover) {
                        filter: blur(var(--quantum-blur));
                        transition: filter 0.5s cubic-bezier(0.4, 0, 0.2, 1);
                    }
                    .quantum-substrate:hover {
                        filter: blur(0);
                    }
                ` : ''}
            `}</style>
        </>
    );
}
