"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import * as faceapi from "face-api.js";

export default function FaceCam() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const THRESHOLD = 0.55;

  const [cameraReady, setCameraReady] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [distance, setDistance] = useState<number | null>(null);

  async function loadModels() {
    try {
      setError(null);
      const MODEL_URL = "/models";

      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);

      setModelsLoaded(true);
    } catch (e) {
      console.error(e);
      setError("No se pudieron cargar los modelos. Revisa /public/models y la ruta /models.");
    }
  }

  function euclideanDistance(a: number[], b: number[]) {
    return Math.sqrt(a.reduce((sum, val, i) => sum + (val - b[i]) ** 2, 0));
  }

  async function analyzeSnapshotAndSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!modelsLoaded) {
      setError("Modelos no cargados todavía.");
      return;
    }

    setInfo(null);
    setDistance(null);

    const detection = await faceapi
      .detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      setError("No se detectó ninguna cara. Prueba con más luz y mirando a cámara.");
      return;
    }

    setError(null);

    const descriptor = Array.from(detection.descriptor);
    localStorage.setItem("face_descriptor_demo", JSON.stringify(descriptor));

    setInfo("REGISTRO OK: cara detectada y descriptor guardado en localStorage (face_descriptor_demo).");
  }

  async function loginWithFace() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!modelsLoaded) {
      setError("Modelos no cargados todavía.");
      return;
    }

    const stored = localStorage.getItem("face_descriptor_demo");
    if (!stored) {
      setError("No hay cara registrada. Pulsa primero \"Capturar y Registrar\".");
      return;
    }

    setInfo(null);
    setDistance(null);

    const storedDescriptor = JSON.parse(stored) as number[];

    const detection = await faceapi
      .detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      setError("No se detectó ninguna cara para el login.");
      return;
    }

    const currentDescriptor = Array.from(detection.descriptor);
    const d = euclideanDistance(storedDescriptor, currentDescriptor);
    setDistance(d);

    if (d < THRESHOLD) {
      setError(null);
      setInfo(`LOGIN CORRECTO (distancia ${d.toFixed(3)} < ${THRESHOLD})`);
    } else {
      setInfo(null);
      setError(`LOGIN FALLIDO (distancia ${d.toFixed(3)} >= ${THRESHOLD})`);
    }
  }

  // Capturar frame del video al canvas
  function capture(then: "save" | "login") {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const w = video.videoWidth;
    const h = video.videoHeight;

    if (!w || !h) {
      setError("La cámara aún no está lista (videoWidth/videoHeight = 0).");
      return;
    }

    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, w, h);

    if (then === "save") analyzeSnapshotAndSave();
    if (then === "login") loginWithFace();
  }

  function resetRegisteredFace() {
    localStorage.removeItem("face_descriptor_demo");
    setError(null);
    setInfo("Registro borrado. Vuelve a capturar para registrar de nuevo.");
    setDistance(null);
  }

  const [aiAnswer, setAiAnswer] = useState("");
  const [loadingAI, setLoadingAI] = useState(false);

  // Arrancar cámara + cargar modelos
  useEffect(() => {
    let stream: MediaStream | null = null;

    async function startCamera() {
      try {
        setError(null);

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });

        if (!videoRef.current) return;

        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        setCameraReady(true);
      } catch (e) {
        console.error(e);
        setError("No se pudo acceder a la cámara. Revisa permisos del navegador.");
      }
    }

    startCamera();
    loadModels();

    return () => {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // SERGIO: Nueva función: captura la cara para enviarla a la IA
  async function askAIWithPhoto() {
    const foto_guardada = canvasRef.current;
    if (!foto_guardada) return;

    if (!modelsLoaded) {
      setError("Modelos no cargados todavía.");
      return;
    }

    const detection = await faceapi
      .detectSingleFace(foto_guardada, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (!detection) {
      setError("No se detectó ninguna cara para preguntar a la IA.");
      return;
    }

    setError(null);
    console.log("Cara capturada para preguntar a la IA (aún sin enviar).");

    const { x, y, width, height } = detection.detection.box;
    const faceCanvas = document.createElement("canvas");
    faceCanvas.width = width;
    faceCanvas.height = height;

    const ctx = faceCanvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(
        foto_guardada,
        x,
        y,
        width,
        height,
        0,
        0,
        width,
        height
      );
    } else {
      setError("Error al coger la cara en la variable ctx");
      return;
    }

    const faceBase64 = faceCanvas.toDataURL("image/jpeg");
    console.log("Cara recortada lista para enviar a la IA");
    console.log(faceBase64);

    setLoadingAI(true);

    fetch("/api/ask-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: faceBase64,
        question: "Describe la expresión facial",
      }),
    })
      .then(async (res) => {
        const text = await res.text();
        console.log("STATUS:", res.status);
        console.log("RAW RESPONSE:", text);

        if (!res.ok) throw new Error(text);
        return JSON.parse(text);
      })
      .then((data) => {
        setAiAnswer(data.content || "Sin respuesta");
      })
      .catch((err) => {
        console.error("ERROR IA:", err);
        setAiAnswer("Error al consultar la IA (ver consola)");
      })
      .finally(() => {
        setLoadingAI(false);
      });
  }


  // return final. Estilo futurista
  return (
    <section style={styles.shell}>
      <style>{`
        @keyframes scan {
          0% { transform: translateY(-120%); opacity: 0; }
          20% { opacity: 0.7; }
          50% { opacity: 0.95; }
          80% { opacity: 0.7; }
          100% { transform: translateY(120%); opacity: 0; }
        }
        @keyframes pulse {
          0%, 100% { box-shadow: 0 0 0 rgba(0, 255, 209, 0); }
          50% { box-shadow: 0 0 30px rgba(0, 255, 209, 0.22); }
        }
        @media (max-width: 900px) {
          .face-grid { grid-template-columns: 1fr; }
          .face-card { padding: 22px; }
        }
        .focusable:focus-visible {
          outline: 2px solid rgba(0, 255, 209, 0.7);
          outline-offset: 2px;
        }
      `}</style>

      <div style={styles.card} className="face-card">
        <div style={styles.ambientGlow} />
        <header style={styles.header}>
          <div style={styles.badge}>NEO ACCESS</div>
          <h1 style={styles.title}>Face Login</h1>
          <p style={styles.subtitle}>Registro biométrico y verificación local en tiempo real</p>
        </header>

        <div style={styles.statusRow} role="status" aria-live="polite">
          <div style={styles.statusChip}>
            <span style={styles.statusLabel}>CÁMARA</span>
            <span style={styles.statusValue}>{cameraReady ? "LISTA" : "CARGANDO"}</span>
          </div>
          <div style={styles.statusChip}>
            <span style={styles.statusLabel}>MODELOS</span>
            <span style={styles.statusValue}>{modelsLoaded ? "LISTOS" : "CARGANDO"}</span>
          </div>
          <div style={styles.statusChip}>
            <span style={styles.statusLabel}>DIST</span>
            <span style={styles.statusValue}>{distance !== null ? distance.toFixed(3) : "--"}</span>
          </div>
        </div>

        <div
          style={{
            ...styles.alertBase,
            ...(error ? styles.alertError : info ? styles.alertInfo : styles.alertNeutral),
          }}
          role={error ? "alert" : "status"}
          aria-live={error ? "assertive" : "polite"}
        >
          {error || info || (cameraReady && modelsLoaded ? "Listo para capturar." : "Inicializando sistema.")}
        </div>

        <div style={styles.contentGrid} className="face-grid">
          <div style={styles.videoColumn}>
            <div style={styles.videoFrame}>
              <div style={styles.frameGlow} />
              <video ref={videoRef} playsInline muted style={styles.video} />
              <div style={styles.scanline} />
              <div style={styles.videoOverlay}>
                <div style={styles.overlayLabel}>IDENTIFICACIÓN EN VIVO</div>
                <div style={styles.overlayRow}>
                  <span>{cameraReady ? "CAM LISTA" : "CAM CARGANDO"}</span>
                  <span>{modelsLoaded ? "MODEL OK" : "MODEL CARGANDO"}</span>
                </div>
              </div>
            </div>

            <div style={styles.canvasFrame}>
              <div style={styles.canvasTitle}>Snapshot</div>
              <canvas ref={canvasRef} style={styles.canvas} />
              <div style={styles.meter}>
                <div style={styles.meterLabel}>Coincidencia</div>
                <div style={styles.meterTrack}>
                  <div
                    style={{
                      ...styles.meterFill,
                      width:
                        distance === null
                          ? "0%"
                          : `${Math.max(0, Math.min(1, 1 - distance / THRESHOLD)) * 100}%`,
                    }}
                  />
                </div>
                <div style={styles.meterHint}>
                  {distance === null ? "Sin cálculo todavía." : `Umbral ${THRESHOLD} | Dist ${distance.toFixed(3)}`}
                </div>
              </div>
            </div>
          </div>

          <div style={styles.sideColumn}>
            <div style={styles.actions}>
              <button
                onClick={() => capture("save")}
                disabled={!cameraReady || !modelsLoaded}
                style={{
                  ...styles.buttonPrimary,
                  ...(cameraReady && modelsLoaded ? {} : styles.buttonDisabled),
                }}
                className="focusable"
              >
                Capturar y Registrar
              </button>

              <button
                onClick={() => capture("login")}
                disabled={!cameraReady || !modelsLoaded}
                style={{
                  ...styles.buttonSecondary,
                  ...(cameraReady && modelsLoaded ? {} : styles.buttonDisabled),
                }}
                className="focusable"
              >
                Capturar y Login
              </button>

              <button onClick={resetRegisteredFace} style={styles.buttonGhost} className="focusable">
                Borrar registro
              </button>

              <button onClick={askAIWithPhoto} style={styles.buttonGhostAlt} className="focusable">
                Enviar foto a la IA
              </button>
            </div>

            <div style={styles.aiPanel}>
              <div style={styles.aiHeader}>
                <h3 style={styles.aiTitle}>Respuesta de la IA</h3>
                <span style={styles.aiTag}>Vision</span>
              </div>
              <p style={styles.aiHint}>Analiza la expresión facial recortada desde el snapshot.</p>
              <div style={styles.aiBox}>
                {loadingAI ? "Analizando la imagen..." : aiAnswer || "Pulsa el botón para preguntar a la IA"}
              </div>
            </div>

            <div style={styles.guidePanel}>
              <h3 style={styles.guideTitle}>Flujo rápido</h3>
              <div style={styles.guideStep}>1. Espera a CAM y MODELOS en LISTO.</div>
              <div style={styles.guideStep}>2. Captura y registra tu rostro.</div>
              <div style={styles.guideStep}>3. Captura y login para comparar.</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const styles: Record<string, CSSProperties> = {
  shell: {
    width: "100%",
    maxWidth: 1100,
    margin: "0 auto",
    color: "#EAF7FF",
    fontFamily: "var(--font-sans)",
  },
  card: {
    position: "relative",
    display: "grid",
    gap: 20,
    padding: "28px",
    borderRadius: 28,
    background: "linear-gradient(140deg, rgba(10, 16, 26, 0.92), rgba(6, 28, 34, 0.9))",
    border: "1px solid rgba(120, 220, 255, 0.2)",
    boxShadow: "0 30px 80px rgba(2, 8, 20, 0.55)",
    backdropFilter: "blur(14px)",
    overflow: "hidden",
  },
  ambientGlow: {
    position: "absolute",
    inset: "-40%",
    background:
      "radial-gradient(circle at 25% 25%, rgba(0, 255, 209, 0.15), transparent 45%), radial-gradient(circle at 70% 10%, rgba(0, 180, 255, 0.2), transparent 40%)",
    pointerEvents: "none",
  },
  header: {
    display: "grid",
    gap: 8,
    position: "relative",
    zIndex: 1,
  },
  badge: {
    width: "fit-content",
    padding: "6px 12px",
    borderRadius: 999,
    background: "rgba(0, 255, 209, 0.16)",
    color: "#6FFFD6",
    fontSize: 12,
    letterSpacing: 2,
    fontWeight: 600,
  },
  title: {
    margin: 0,
    fontSize: 32,
    fontWeight: 700,
    letterSpacing: -0.5,
  },
  subtitle: {
    margin: 0,
    opacity: 0.78,
    maxWidth: 560,
    lineHeight: 1.6,
  },
  statusRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: 12,
    position: "relative",
    zIndex: 1,
  },
  statusChip: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "10px 14px",
    borderRadius: 14,
    background: "rgba(12, 25, 40, 0.7)",
    border: "1px solid rgba(102, 199, 255, 0.18)",
    fontFamily: "var(--font-mono)",
    fontSize: 12,
    textTransform: "uppercase",
  },
  statusLabel: {
    color: "#7EE6FF",
    letterSpacing: 1.2,
  },
  statusValue: {
    color: "#EAF7FF",
    fontWeight: 700,
  },
  alertBase: {
    padding: "12px 14px",
    borderRadius: 14,
    position: "relative",
    zIndex: 1,
  },
  alertError: {
    border: "1px solid rgba(255, 90, 110, 0.5)",
    background: "rgba(60, 10, 18, 0.8)",
    color: "#FFD7DD",
  },
  alertInfo: {
    border: "1px solid rgba(80, 255, 204, 0.4)",
    background: "rgba(8, 34, 28, 0.8)",
    color: "#C6FFE8",
  },
  alertNeutral: {
    border: "1px solid rgba(120, 220, 255, 0.2)",
    background: "rgba(10, 20, 32, 0.6)",
    color: "#CDEBFF",
  },
  contentGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(280px, 1.4fr) minmax(260px, 0.9fr)",
    gap: 20,
    position: "relative",
    zIndex: 1,
  },
  videoColumn: {
    display: "grid",
    gap: 14,
  },
  videoFrame: {
    position: "relative",
    borderRadius: 20,
    overflow: "hidden",
    border: "1px solid rgba(126, 230, 255, 0.3)",
    background: "linear-gradient(145deg, rgba(12, 22, 36, 0.9), rgba(5, 38, 46, 0.9))",
    animation: "pulse 6s ease-in-out infinite",
  },
  frameGlow: {
    position: "absolute",
    inset: 0,
    background: "radial-gradient(circle at 20% 20%, rgba(0, 255, 209, 0.18), transparent 55%)",
    pointerEvents: "none",
  },
  video: {
    display: "block",
    width: "100%",
    height: "auto",
  },
  scanline: {
    position: "absolute",
    left: 0,
    right: 0,
    height: "30%",
    top: 0,
    background: "linear-gradient(180deg, rgba(0, 255, 209, 0), rgba(0, 255, 209, 0.25), rgba(0, 255, 209, 0))",
    animation: "scan 4s ease-in-out infinite",
    mixBlendMode: "screen",
    pointerEvents: "none",
  },
  videoOverlay: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    padding: "10px 12px",
    borderRadius: 14,
    background: "rgba(4, 12, 18, 0.65)",
    border: "1px solid rgba(126, 230, 255, 0.2)",
    display: "grid",
    gap: 6,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: "#8EEBFF",
  },
  overlayLabel: {
    fontWeight: 700,
  },
  overlayRow: {
    display: "flex",
    justifyContent: "space-between",
    color: "#EAF7FF",
    fontWeight: 600,
  },
  canvasFrame: {
    display: "grid",
    gap: 8,
    padding: 12,
    borderRadius: 16,
    border: "1px solid rgba(126, 230, 255, 0.2)",
    background: "rgba(7, 18, 28, 0.7)",
  },
  canvasTitle: {
    fontSize: 12,
    letterSpacing: 2,
    textTransform: "uppercase",
    color: "#7EE6FF",
  },
  canvas: {
    width: "100%",
    borderRadius: 12,
    border: "1px solid rgba(126, 230, 255, 0.2)",
    background: "#050B12",
  },
  meter: {
    display: "grid",
    gap: 6,
    marginTop: 8,
  },
  meterLabel: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1.2,
    color: "#7EE6FF",
  },
  meterTrack: {
    height: 8,
    borderRadius: 999,
    background: "rgba(126, 230, 255, 0.2)",
    overflow: "hidden",
  },
  meterFill: {
    height: "100%",
    borderRadius: 999,
    background: "linear-gradient(90deg, rgba(0, 255, 209, 0.9), rgba(0, 180, 255, 0.9))",
    transition: "width 0.3s ease",
  },
  meterHint: {
    fontSize: 11,
    color: "#B7E8FF",
    opacity: 0.75,
  },
  sideColumn: {
    display: "grid",
    gap: 16,
  },
  actions: {
    display: "grid",
    gap: 12,
  },
  buttonPrimary: {
    padding: "12px 16px",
    borderRadius: 14,
    border: "1px solid rgba(0, 255, 209, 0.45)",
    background: "linear-gradient(135deg, rgba(0, 255, 209, 0.85), rgba(0, 180, 255, 0.85))",
    color: "#041018",
    fontWeight: 700,
    cursor: "pointer",
    transition: "transform 0.2s ease",
  },
  buttonSecondary: {
    padding: "12px 16px",
    borderRadius: 14,
    border: "1px solid rgba(127, 221, 255, 0.5)",
    background: "rgba(14, 32, 48, 0.9)",
    color: "#EAF7FF",
    fontWeight: 600,
    cursor: "pointer",
  },
  buttonGhost: {
    padding: "10px 16px",
    borderRadius: 14,
    border: "1px solid rgba(126, 230, 255, 0.25)",
    background: "transparent",
    color: "#D5F6FF",
    fontWeight: 600,
    cursor: "pointer",
  },
  buttonGhostAlt: {
    padding: "10px 16px",
    borderRadius: 14,
    border: "1px solid rgba(0, 255, 209, 0.35)",
    background: "rgba(0, 255, 209, 0.12)",
    color: "#6FFFD6",
    fontWeight: 600,
    cursor: "pointer",
  },
  buttonDisabled: {
    opacity: 0.45,
    cursor: "not-allowed",
    transform: "none",
  },
  aiPanel: {
    padding: 16,
    borderRadius: 18,
    border: "1px solid rgba(126, 230, 255, 0.2)",
    background: "rgba(8, 16, 26, 0.85)",
    display: "grid",
    gap: 10,
  },
  aiHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  aiTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 700,
  },
  aiTag: {
    padding: "4px 8px",
    borderRadius: 10,
    background: "rgba(0, 180, 255, 0.2)",
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: "#8EEBFF",
  },
  aiHint: {
    margin: 0,
    opacity: 0.7,
    fontSize: 13,
    lineHeight: 1.5,
  },
  aiBox: {
    borderRadius: 12,
    border: "1px solid rgba(126, 230, 255, 0.2)",
    background: "rgba(6, 12, 18, 0.85)",
    padding: 12,
    minHeight: 90,
    fontFamily: "var(--font-mono)",
    fontSize: 12,
    lineHeight: 1.6,
  },
  guidePanel: {
    padding: 16,
    borderRadius: 18,
    border: "1px solid rgba(126, 230, 255, 0.2)",
    background: "rgba(6, 10, 18, 0.75)",
    display: "grid",
    gap: 8,
  },
  guideTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 700,
  },
  guideStep: {
    fontSize: 13,
    color: "#CDEBFF",
    opacity: 0.85,
  },
};
