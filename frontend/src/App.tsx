import { useGame } from './useGame';
import { Home } from './components/Home';
import { Lobby } from './components/Lobby';
import { GameTable } from './components/GameTable';
import './App.css';

function App() {
  const game = useGame();

  return (
    <div className="app">
      {!game.connected && (
        <div className="app__connection" role="status">
          {game.phase === 'home'
            ? 'Connecting to the game server… the free server can take up to a minute to wake up.'
            : 'Connection lost. Reconnecting…'}
        </div>
      )}
      {game.error &&<div className="app__toast" role="alert">{game.error}</div>}

      {game.phase === 'home' && <Home onCreate={game.createRoom} onJoin={game.joinRoom} />}

      {game.phase === 'lobby' && game.room && (
        <Lobby
          room={game.room}
          players={game.players}
          playerId={game.playerId}
          onUpdateHouseRules={game.updateHouseRules}
          onStart={game.startGame}
          onLeave={game.leaveRoom}
        />
      )}

      {game.phase === 'game' && game.gameState && game.room && (
        <GameTable
          gameState={game.gameState}
          yourHand={game.yourHand}
          playerId={game.playerId}
          houseRules={game.room.houseRules}
          winner={game.winner}
          onPlay={game.playCard}
          onDraw={game.drawCard}
          onPass={game.passTurn}
          onCallUno={game.callUno}
          onChallenge={game.challengeDraw4}
          onLeave={game.leaveRoom}
        />
      )}
    </div>
  );
}

export default App;
