import { Routes, Route } from "react-router-dom";
import Layout from "./components/Layout";
import ImportUser from "./components/ImportUser";
import GameList from "./components/GameList";
import GameViewer from "./pages/GameViewer";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<ImportUser />} />
        <Route path="games" element={<GameList />} />
        <Route path="game/:gameId" element={<GameViewer />} />
      </Route>
    </Routes>
  );
}
