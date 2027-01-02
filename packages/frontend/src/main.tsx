import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AdbProvider } from "./components/adb";
import { CommandMenu } from "./components/CommandMenu";
import { ForYouProvider } from "./components/forYou";
import { NewIdeaProvider } from "./components/newIdeaContext";
import { ProjectFilterProvider } from "./components/projectFilterContext";
import { NotifySettingsProvider } from "./components/notifySettings";
import { RemoteGate } from "./components/remote";
import { RestartProvider } from "./components/restart";
import { ThemeProvider } from "./components/theme";
import { UsageProvider } from "./components/usage";
import { Bin } from "./pages/Bin";
import { Board } from "./pages/Board";
import { Card } from "./pages/Card";
import { Computer } from "./pages/Computer";
import { ForYou } from "./pages/ForYou";
import { Ideas } from "./pages/Ideas";
import { MockupView } from "./pages/MockupView";
import { Next } from "./pages/Next";
import { Project } from "./pages/Project";
import { ProjectChat } from "./pages/ProjectChat";
import { Projects } from "./pages/Projects";
import { RolePrompts } from "./pages/RolePrompts";
import { Sessions } from "./pages/Sessions";
import { Tokens } from "./pages/Tokens";
import { History } from "./pages/History";
import { Settings } from "./pages/Settings";
import { Stats } from "./pages/Stats";
import { Usage } from "./pages/Usage";
import "./styles/tokens.css";
import "./styles/global.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
    <BrowserRouter>
      <RemoteGate>
      <ProjectFilterProvider>
        <ForYouProvider>
          <UsageProvider>
            <AdbProvider>
            <RestartProvider>
            <NotifySettingsProvider>
            <NewIdeaProvider>
              <Routes>
                <Route path="/" element={<ForYou />} />
                <Route path="/board" element={<Board />} />
                <Route path="/next" element={<Next />} />
                <Route path="/cards/:id" element={<Card />} />
                <Route path="/cards/:id/sessions" element={<Sessions />} />
                <Route path="/cards/:id/sessions/:sessionId" element={<Sessions />} />
                <Route path="/cards/:id/tokens" element={<Tokens />} />
                <Route path="/cards/:id/history" element={<History />} />
                <Route path="/cards/:id/history/:visitId" element={<History />} />
                <Route path="/cards/:id/mockup" element={<MockupView />} />
                <Route path="/projects/:projectId" element={<Project />} />
                <Route path="/projects/:projectId/chat" element={<ProjectChat />} />
                <Route path="/projects/:projectId/chat/:chatId" element={<ProjectChat />} />
                <Route path="/projects/:projectId/ideas" element={<Ideas />} />
                {/* A paired phone that scans its code again lands here: the gate has nothing left to pair. */}
                <Route path="/pair/:code" element={<Navigate to="/" replace />} />
                <Route path="/for-you" element={<Navigate to="/" replace />} />
                <Route path="/projects" element={<Projects />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/usage" element={<Usage />} />
                <Route path="/computer" element={<Computer />} />
                <Route path="/stats" element={<Stats />} />
                <Route path="/bin" element={<Bin />} />
                <Route path="/roles" element={<RolePrompts />} />
                <Route path="/roles/:name" element={<RolePrompts />} />
                <Route path="/roles/shared/:shared" element={<RolePrompts />} />
              </Routes>
              <CommandMenu />
            </NewIdeaProvider>
            </NotifySettingsProvider>
          </RestartProvider>
            </AdbProvider>
          </UsageProvider>
        </ForYouProvider>
      </ProjectFilterProvider>
      </RemoteGate>
    </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);
