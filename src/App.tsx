import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Home } from './screens/Home'
import { Count } from './screens/Count'
import { Leaderboard } from './screens/Leaderboard'
import { LiveTable } from './screens/LiveTable'
import { Settlement } from './screens/Settlement'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/g/:groupId/new" element={<Navigate to="../leaderboard" relative="path" replace />} />
        <Route path="/n/:nightId" element={<LiveTable />} />
        <Route path="/n/:nightId/count" element={<Count />} />
        <Route path="/n/:nightId/settle" element={<Settlement />} />
        <Route path="/g/:groupId/leaderboard" element={<Leaderboard />} />
      </Routes>
    </BrowserRouter>
  )
}
