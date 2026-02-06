import FaceCam from "./components/FaceCam";

export default function Page() {
  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px",
        display: "grid",
        placeItems: "center",
        background:
          "radial-gradient(circle at top, rgba(0, 255, 209, 0.2), transparent 55%), radial-gradient(circle at 20% 20%, rgba(0, 180, 255, 0.18), transparent 45%), #040A12",
      }}
    >
      <FaceCam />
    </main>
  );
}
