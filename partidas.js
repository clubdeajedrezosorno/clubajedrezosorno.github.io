import { Chess } from './data/partidas/vendor/chess-1.4.0.js';

const PGN_COLLECTIONS = [
    { label: 'Demostraciones del Club', path: 'data/partidas/partidas.pgn' },
    { label: 'Tomás Novakovic vs. Jorge Castilla', path: 'data/partidas/lichess_study_amigos-y-ranco-7_tomas-novakovic-vs-jorge-castilla_by_GranTorre_2026.12.10.pgn' },
];
const PIECES = {
    wk: 'white-king', wq: 'white-queen', wr: 'white-rook', wb: 'white-bishop', wn: 'white-knight', wp: 'white-pawn',
    bk: 'black-king', bq: 'black-queen', br: 'black-rook', bb: 'black-bishop', bn: 'black-knight', bp: 'black-pawn',
};
const FILES = 'abcdefgh';
const RANKS = '87654321';
const elements = {
    selector: document.getElementById('gameSelect'),
    whiteName: document.getElementById('whiteName'),
    blackName: document.getElementById('blackName'),
    whiteScore: document.getElementById('whiteScore'),
    blackScore: document.getElementById('blackScore'),
    whiteCard: document.getElementById('whitePlayerCard'),
    blackCard: document.getElementById('blackPlayerCard'),
    event: document.getElementById('eventName'),
    result: document.getElementById('gameResult'),
    date: document.getElementById('gameDate'),
    board: document.getElementById('chessboard'),
    position: document.getElementById('positionLabel'),
    hint: document.getElementById('boardHint'),
    count: document.getElementById('moveCount'),
    status: document.getElementById('gameStatus'),
    moveTotal: document.getElementById('movesTotal'),
    moves: document.getElementById('movesList'),
};

let games = [];
let currentGame = null;
let currentPly = 0;
let selectedSquare = null;
let squareButtons = new Map();

function makeSquareName(file, rank) {
    return `${FILES[file]}${RANKS[rank]}`;
}

function showStatus(message, isError = false) {
    elements.status.textContent = message;
    elements.status.classList.toggle('error', isError);
}

function getStartingFen(headers) {
    return headers.SetUp === '1' && headers.FEN ? headers.FEN : undefined;
}

function parseGames(pgn, collectionLabel) {
    const parsed = window.PgnParser.parse(pgn, { startRule: 'games' });
    return parsed.map((parsedGame, gameIndex) => {
        const headers = parsedGame.tags || {};
        const chess = new Chess(getStartingFen(headers));
        const positions = [chess.fen()];
        const moves = parsedGame.moves.map((parsedMove) => {
            const san = parsedMove.notation?.notation;
            if (!san) throw new Error(`Falta la notación de una jugada en la partida ${gameIndex + 1}.`);
            const move = chess.move(san);
            positions.push(chess.fen());
            return { ...move, number: parsedMove.moveNumber || Math.ceil(positions.length / 2) };
        });
        return {
            headers,
            moves,
            positions,
            label: headers.Event || `${collectionLabel} · Partida ${gameIndex + 1}`,
            collectionLabel,
        };
    });
}

async function loadCollections() {
    if (!window.PgnParser?.parse) throw new Error('No se pudo cargar el parser PGN local.');
    const loaded = await Promise.all(PGN_COLLECTIONS.map(async (collection) => {
        const response = await fetch(collection.path, { cache: 'no-cache' });
        if (!response.ok) throw new Error(`No se pudo leer ${collection.path} (${response.status}).`);
        return parseGames(await response.text(), collection.label);
    }));
    games = loaded.flat();
    if (!games.length) throw new Error('El archivo PGN no contiene partidas.');
    elements.selector.replaceChildren();
    games.forEach((game, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        const white = game.headers.White || 'Blancas';
        const black = game.headers.Black || 'Negras';
        const matchup = `${white} vs ${black}`;
        option.textContent = game.label === matchup ? matchup : `${game.label} · ${matchup}`;
        elements.selector.append(option);
    });
    elements.selector.disabled = false;
    showGame(0);
}

function renderBoard() {
    if (!currentGame) return;
    const board = new Chess(currentGame.positions[currentPly]).board();
    const lastMove = currentPly > 0 ? currentGame.moves[currentPly - 1] : null;
    const expectedMove = currentPly < currentGame.moves.length ? currentGame.moves[currentPly] : null;
    elements.board.replaceChildren();
    squareButtons = new Map();

    board.forEach((rank, row) => rank.forEach((piece, column) => {
        const square = makeSquareName(column, row);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `square ${(row + column) % 2 === 0 ? 'light' : 'dark'}`;
        button.dataset.square = square;
        const pieceName = piece ? `${piece.color === 'w' ? 'Blanca' : 'Negra'} ${pieceNames[piece.type]}` : 'vacía';
        button.setAttribute('aria-label', `${square}, ${pieceName}`);
        button.setAttribute('aria-pressed', 'false');
        if (piece) {
            const illustration = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            illustration.classList.add('piece');
            illustration.setAttribute('viewBox', '0 0 100 100');
            illustration.setAttribute('aria-hidden', 'true');
            illustration.setAttribute('focusable', 'false');
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            use.setAttribute('href', `data/partidas/piezas.svg#${PIECES[`${piece.color}${piece.type}`]}`);
            illustration.append(use);
            button.append(illustration);
        }
        if (column === 0 || row === 7) {
            const coordinate = document.createElement('span');
            coordinate.className = 'coordinate';
            coordinate.setAttribute('aria-hidden', 'true');
            coordinate.textContent = column === 0 ? RANKS[row] : FILES[column];
            button.append(coordinate);
        }
        if (lastMove && (lastMove.from === square || lastMove.to === square)) button.classList.add('last-move');
        button.addEventListener('click', () => handleSquareClick(square));
        squareButtons.set(square, button);
        elements.board.append(button);
    }));

    if (selectedSquare && expectedMove?.from === selectedSquare) {
        squareButtons.get(selectedSquare)?.classList.add('selected');
        squareButtons.get(selectedSquare)?.setAttribute('aria-pressed', 'true');
        const target = squareButtons.get(expectedMove.to);
        if (target) target.classList.add(board[7 - Number(expectedMove.to[1])][FILES.indexOf(expectedMove.to[0])] ? 'target-occupied' : 'target');
    }
}

const pieceNames = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' };

function handleSquareClick(square) {
    if (!currentGame || currentPly >= currentGame.moves.length) return;
    const expectedMove = currentGame.moves[currentPly];
    if (selectedSquare === expectedMove.from && square === expectedMove.to) {
        selectedSquare = null;
        goToPly(currentPly + 1);
        return;
    }
    if (square === expectedMove.from) {
        selectedSquare = square;
        elements.hint.textContent = `Ahora selecciona ${expectedMove.to} para reproducir ${expectedMove.san}.`;
    } else {
        selectedSquare = null;
        elements.hint.textContent = 'Selecciona la pieza indicada y su destino para avanzar en la partida.';
    }
    renderBoard();
}

function renderMoves() {
    elements.moves.replaceChildren();
    elements.moves.scrollTop = 0;
    const rows = new Map();
    currentGame.moves.forEach((move, index) => {
        const moveNumber = Math.ceil((index + 1) / 2);
        let row = rows.get(moveNumber);
        if (!row) {
            row = document.createElement('div');
            row.className = 'move-row';
            const number = document.createElement('span');
            number.className = 'move-number';
            number.textContent = `${moveNumber}.`;
            row.append(number, makeMoveCell('white'), makeMoveCell('black'));
            rows.set(moveNumber, row);
            elements.moves.append(row);
        }
        const side = index % 2 === 0 ? 1 : 2;
        const cell = row.children[side];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'move-button';
        button.dataset.ply = String(index + 1);
        button.textContent = move.san;
        button.setAttribute('aria-label', `${moveNumber}${side === 1 ? '.' : '…'} ${move.san}`);
        button.addEventListener('click', () => goToPly(index + 1));
        cell.append(button);
    });
    if (!currentGame.moves.length) {
        const empty = document.createElement('p');
        empty.className = 'moves-empty';
        empty.textContent = 'Esta partida no contiene jugadas.';
        elements.moves.append(empty);
    }
    elements.moveTotal.textContent = `${currentGame.moves.length} ${currentGame.moves.length === 1 ? 'jugada' : 'jugadas'}`;
    updateMoveSelection();
}

function makeMoveCell(side) {
    const cell = document.createElement('span');
    cell.className = `move-cell move-${side}`;
    return cell;
}

function updateMoveSelection() {
    elements.moves.querySelectorAll('.move-button').forEach((button) => {
        const isCurrent = Number(button.dataset.ply) === currentPly;
        button.classList.toggle('current', isCurrent);
        if (isCurrent) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
    });
    const currentMove = elements.moves.querySelector('.move-button.current');
    if (currentMove) {
        const listBounds = elements.moves.getBoundingClientRect();
        const moveBounds = currentMove.getBoundingClientRect();
        const moveTop = moveBounds.top - listBounds.top + elements.moves.scrollTop;
        const moveBottom = moveTop + moveBounds.height;
        if (moveTop < elements.moves.scrollTop) elements.moves.scrollTop = moveTop;
        else if (moveBottom > elements.moves.scrollTop + elements.moves.clientHeight) {
            elements.moves.scrollTop = moveBottom - elements.moves.clientHeight;
        }
    }
}

function setPlayerScore(result, color) {
    if (result === '1/2-1/2') return '½';
    if (result === '1-0') return color === 'white' ? '1' : '0';
    if (result === '0-1') return color === 'black' ? '1' : '0';
    return '';
}

function showGame(index) {
    currentGame = games[index];
    currentPly = 0;
    selectedSquare = null;
    if (!currentGame) return;
    const { headers } = currentGame;
    const result = headers.Result || '*';
    elements.whiteName.textContent = headers.White || 'Blancas';
    elements.blackName.textContent = headers.Black || 'Negras';
    elements.event.textContent = headers.Event || currentGame.collectionLabel;
    elements.result.textContent = result;
    const dateValue = typeof headers.Date === 'string' ? headers.Date : headers.Date?.value;
    elements.date.textContent = typeof dateValue === 'string' && !dateValue.includes('?')
        ? dateValue.replaceAll('.', '·')
        : 'Fecha no indicada';
    elements.whiteScore.textContent = setPlayerScore(result, 'white');
    elements.blackScore.textContent = setPlayerScore(result, 'black');
    renderMoves();
    renderPosition();
    showStatus(`${currentGame.moves.length} jugadas legales cargadas.`);
}

function goToPly(ply) {
    if (!currentGame) return;
    currentPly = Math.max(0, Math.min(currentGame.moves.length, ply));
    selectedSquare = null;
    elements.hint.textContent = 'Selecciona la pieza indicada y su destino para avanzar en la partida.';
    renderPosition();
}

function renderPosition() {
    renderBoard();
    updateMoveSelection();
    elements.count.textContent = `${currentPly} / ${currentGame.moves.length}`;
    elements.position.textContent = currentPly === 0
        ? 'Posición inicial'
        : `Jugada ${Math.ceil(currentPly / 2)}${currentPly % 2 ? ' · Blancas' : ' · Negras'}`;
    document.querySelector('[data-action="first"]').disabled = currentPly === 0;
    document.querySelector('[data-action="previous"]').disabled = currentPly === 0;
    document.querySelector('[data-action="next"]').disabled = currentPly === currentGame.moves.length;
    document.querySelector('[data-action="last"]').disabled = currentPly === currentGame.moves.length;
}

document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
        if (button.dataset.action === 'first') goToPly(0);
        if (button.dataset.action === 'previous') goToPly(currentPly - 1);
        if (button.dataset.action === 'next') goToPly(currentPly + 1);
        if (button.dataset.action === 'last') goToPly(currentGame.moves.length);
    });
});
elements.selector.addEventListener('change', () => showGame(Number(elements.selector.value)));

document.addEventListener('keydown', (event) => {
    if (!currentGame || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="combobox"], [role="listbox"]')) return;
    if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToPly(currentPly - 1);
    } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToPly(currentPly + 1);
    }
});

loadCollections().catch((error) => {
    showStatus(error.message || 'No se pudieron cargar las partidas.', true);
    elements.board.replaceChildren();
    const message = document.createElement('p');
    message.className = 'error-panel';
    message.textContent = 'No fue posible cargar las partidas de demostración. Comprueba que el sitio se esté sirviendo desde un servidor web y vuelve a intentarlo.';
    elements.board.append(message);
    elements.selector.disabled = true;
});
