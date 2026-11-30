const e = require('../data/emoji.js');
let lastPicked = null;
//
function pick(arr) {
    if (!arr || arr.length === 0) return '';
    if (arr.length === 1) return arr[0];

    const filtered = arr.filter(item => item !== lastPicked);
    const pool = filtered.length > 0 ? filtered : arr;

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    lastPicked = chosen;
    return chosen;
}

function getPointEmoji(level = 'green') {
    let em;
    if (level === 'red') em = e.red_point;
    else if (level === 'yellow') em = e.yellow_point;
    else em = e.green_point;

    const emStr = em ? `${em}`.trim() : '';
    return emStr || '⚙️';
}

function fmt(text, level = 'green') {
    const icon = getPointEmoji(level);
    return `> ${icon} *"${text}"*`;
}

function col(c) {
    return `Column ${c + 1}`;
}

// ctx { blocked, createdThreat, tookCenter, aiThreats, humanThreats, aiCol, playerCol, totalPieces }
function getTurnTaunt(ctx) {
    const pool = [];
    const late = ctx.totalPieces > 28;
    const mid = ctx.totalPieces > 12 && !late;

    if (ctx.blocked) {
        if (late) {
            pool.push(
                `YOU THOUGHT THAT WOULD WORK? ${col(ctx.aiCol)}. AHAHAHAHAHAHAHAHA`,
                `${col(ctx.playerCol)} INTO ${col(ctx.aiCol)}. I SAW THE LINE BEFORE YOU DROPPED IT!!!`,
                `DENIED. NOW YOUR NEXT WINNING SQUARE IS MINE TOO.`,
                `what are you doiiiinnnnngg...`,
                `NICE TRY AT ${col(ctx.playerCol)}, BALDASS. SHUT DOWN AT ${col(ctx.aiCol)}.`,
                `DID YOU ACTUALLY THINK I'D MISS ${col(ctx.aiCol)}?? EMBARRASSING.`,
                `NOPE. ${col(ctx.aiCol)} IS LOCKED. CRY ABOUT IT.`,
                `BRO REALLY DROPPED ${col(ctx.playerCol)} HOPING I WAS BLIND AHAHAHAHA`
            );
        } else {
            pool.push(
                `${col(ctx.aiCol)}. Did you really think I'd let that through? ehh`,
                `Blocked. You ain't slick.`,
                `Saw that coming from ${col(ctx.playerCol)}. Pathetic.`,
                `That was your big plan? shut it down without even trying.`,
                `You're so predictable it's boring.`,
                `Really? ${col(ctx.playerCol)}? My grandma could spot that from a mile away.`,
                `Denied. Stick to tic-tac-toe, this is clearly too much for you.`,
                `You dropped ${col(ctx.playerCol)} with full confidence too lmao. Blocked.`,
                `Cute little setup at ${col(ctx.playerCol)}. Gone.`
            );
        }
    }

    if (ctx.playerBlocked) {
        if (late) {
            pool.push(
                `YOU BLOCKED ${col(ctx.playerCol)}?! CELEBRATE WHILE YOU STILL CAN.`,
                `A DESPERATE BLOCK AT ${col(ctx.playerCol)}. YOU'RE ONLY PROLONGING THE SUFFERING.`,
                `YOU STOPPED THAT ONE, BUT YOU CAN'T COVER THE REST!`,
                `CONGRATS ON FINDING ${col(ctx.playerCol)} AFTER STARING AT THE BOARD FOR TEN MINUTES.`,
                `BLOCKING ${col(ctx.playerCol)} WON'T SAVE YOU FROM THE REST OF THE BOARD.`
            );
        } else {
            pool.push(
                `You blocked that? Good eyes, baldass. Now find the next one.`,
                `Cute block at ${col(ctx.playerCol)}. You bought yourself one extra turn.`,
                `You stopped one line. Did you really think that was my only route?`,
                `Congratulations on noticing the obvious. It won't save you.`,
                `You blocked it. Don't flatter yourself, anyone with working eyes would have.`,
                `Wow, you actually blocked ${col(ctx.playerCol)}. Want a medal?`,
                `You delayed the inevitable by one turn. Proud of yourself?`,
                `Bare minimum defense at ${col(ctx.playerCol)}. Let's see how long that lasts.`,
            );
        }
    }

    if (ctx.createdThreat && ctx.aiThreats >= 2) {
        if (late) {
            pool.push(
                `TWO PLAYABLE WINNING MOVES. You can block one.`,
                `YOU CAN'T BLOCK BOTH. THIS IS OVER!!!!.`,
                `${ctx.aiThreats} THREATS. YOU GET TO STOP ONE. GOOD LUCK WITH THE REST.`,
                `CHECKMATE IN CONNECT 4 HAHAHAHA. PICK WHICH WAY YOU WANT TO LOSE.`,
                `${ctx.aiThreats} WINNING SQUARES OPEN. DO THE MATH, BALDASS.`,
                `IT'S COOKED. ${col(ctx.aiCol)} JUST ENDED YOUR WHOLE CAREER.`
            );
        } else {
            pool.push(
                `Two playable winning squares. You can only cover one.`,
                `${col(ctx.aiCol)} opens it up. You're stuck now.`,
                `I made a fork. Whichever threat you block, the other one stays live.`,
                `I'd feel bad, but you walked right into this one.`,
                `Pick your poison. ${ctx.aiThreats} live threats and only one piece per turn.`,
                `You walked straight into a fork. Actually embarrassing.`,
                `${col(ctx.aiCol)} seals it. Go ahead and pretend you can block both.`
            );
        }
    } else if (ctx.createdThreat) {
        if (late) {
            pool.push(
                `THREE CONNECTED. ONE MORE AND YOU'RE DONE`,
                `I have a winning square ready. Find it before I do.`,
                `${col(ctx.aiCol)} gave me a live threat. Your move has to answer it.`,
                `MISS THIS BLOCK AND IT'S LIGHTS OUT.`,
                `ONE SQUARE AWAY. BETTER NOT BLINK.`,
                `${col(ctx.aiCol)} PUTS YOU ON LIFE SUPPORT. BLOCK IT OR GET COOKED.`
            );
        } else {
            pool.push(
                `I have a playable threat now. Better find the square.`,
                `${col(ctx.aiCol)} opened a winning line. Are you paying attention?`,
                `One winning square is live. You know what comes next, right..?`,
                `Clock's ticking. Miss the block and this game is over.`,
                `I'm one piece away. Try not to choke.`,
                `See the threat off ${col(ctx.aiCol)}? Or should I draw you a map?`
            );
        }
    }

    if (ctx.tookCenter && ctx.totalPieces <= 6) {
        pool.push(
            `Center is mine. Everything flows from here.`,
            `${col(3)}. The strongest spot on the board. Obviously I'm taking it, baldass.`,
            `Thanks for leaving ${col(3)} wide open. Free real estate.`,
            `Control the center, control the game. First day playing Connect 4?`
        );
    }

    if (ctx.humanThreats === 0 && ctx.totalPieces > 6 && !ctx.playerBlocked) {
        if (late) {
            pool.push(
                `${col(ctx.playerCol)}? THAT'S YOUR MOVE? WITH THE BOARD ALMOST FULL?`,
                `WASTING YOUR LAST COLUMNS ON NOTHING. BEAUTIFUL.`,
                `JUST CLICKING RANDOM COLUMNS AT THIS POINT HUH?`,
                `${col(ctx.playerCol)}?? ARE YOU EVEN LOOKING AT THE SCREEN?!`
            );
        } else {
            pool.push(
                `${col(ctx.playerCol)}? That does absolutely nothing.`,
                `Interesting. A move with zero purpose. Bald strategy.`,
                `${col(ctx.playerCol)}. Not a threat, not a block. Just... there.`,
                `Were you trying to do something with that? Genuine question.`,
                `You put a piece down. Congratulations. It means nothinnnng.`,
                `Did your cat walk across the keyboard or did you actually mean to play ${col(ctx.playerCol)}?`,
                `Zero threats. Zero defense. Pure vibes at ${col(ctx.playerCol)}.`,
                `That move in ${col(ctx.playerCol)} just lowered the average IQ of this server.`,
                `Bold of you to play ${col(ctx.playerCol)} when it accomplishes literally nothing.`
            );
        }
    }

    if (ctx.humanThreats >= 2 && !ctx.blocked) {
        pool.push(
            `Cute. You've got lines building. Won't save you.`,
            `You have ${ctx.humanThreats} playable winning squares. I have the better reply.`,
            `I see those ${ctx.humanThreats} threats. Keep building, I'm counting the counters.`,
            `Oh, ${ctx.humanThreats} threats? Adorable. Watch them collapse anyway.`,
            `You think having ${ctx.humanThreats} lines means you're winning? Delusional.`
        );
    }
    //
    if (ctx.totalPieces <= 6) {
        pool.push(
            `We're just starting. Enjoy this part. It's the only part you'll enjoy.`,
            `${col(ctx.playerCol)}, then ${col(ctx.aiCol)}. Go on.`,
            `Opening moves. Show me if you're worth my time.`,
            `Alright. Not bad so far. That'll change.`,
            `Warming up on you already. Don't embarrass yourself too fast.`,
            `${col(ctx.playerCol)}? Alright, I've seen enough. You're losing this.`,
            `Enjoy having hope while the board's still empty.`
        );
    }
    //
    if (mid) {
        pool.push(
            `${col(ctx.aiCol)}. Every move I make tightens the grip.`,
            `You're halfway through the board and you still don't have a plan.`,
            `The gap between us gets wider every turn.`,
            `Keep playing. I want to see that look when you realize you've already lost.`,
            `Halfway done and you're already sweating. I can tell.`,
            `You're playing checkers while I'm dismantling your whole board.`,
            `Notice how every turn gets harder for you? That's called a skill gap.`
        );
    }
    //
    if (late) {
        pool.push(
            `ALMOST FULL. YOU NEEDED TO WIN FIVE MOVES AGO.`,
            `RUNNING OUT OF SPACE. RUNNING OUT OF OPTIONS.`,
            `THE BOARD'S NEARLY DONE. SO ARE YOU.`,
            `FEW COLUMNS LEFT. NOWHERE TO HIDE.`,
            `NO SPACE LEFT TO BAIL YOU OUT NOW, BALDASS.`,
            `WALLS ARE CLOSING IN. TICK TOCK.`,
            `BOARD'S ALMOST PACKED AND YOU STILL HAVE NOTHING.`
        );
    }

    if (ctx.aiCol === ctx.playerCol) {
        pool.push(
            `Same column. I'm stacking right on top of you.`,
            `${col(ctx.aiCol)}. You drop, I drop. Except mine matters more.`,
            `Thanks for the step stool in ${col(ctx.aiCol)}.`,
            `Anything you drop in ${col(ctx.aiCol)}, I'm using against you.`
        );
    }

    if (Math.abs(ctx.aiCol - ctx.playerCol) === 1) {
        pool.push(
            `Right next to yours. Building beside you whether you like it or not.`,
            `${col(ctx.aiCol)}, one over from your ${col(ctx.playerCol)}. Cozy.`,
            `Invading your personal space at ${col(ctx.aiCol)}. Cry about it.`,
            `Right beside ${col(ctx.playerCol)}. Watch me build off your own setup.`
        );
    }

    if (pool.length === 0) {
        pool.push(
            `${col(ctx.aiCol)}. Your turn. Make it count.`,
            `Placed. React.`,
            `${col(ctx.aiCol)}. Go ahead. I'll wait.`,
            `${col(ctx.aiCol)}. Try not to blunder on the next one.`,
            `Your move. Don't take three business days.`
        );
    }

    const level = late || (ctx.createdThreat && ctx.aiThreats >= 2) ? 'red' : (mid || ctx.blocked || ctx.playerBlocked || ctx.createdThreat ? 'yellow' : 'green');
    return fmt(pick(pool), level);
}

function getStartTaunt() {
    return fmt(pick([
        "You get the first move. I'll take the last one if you leave me a line.",
        "Go ahead. I'll check every column for the reply you missed.",
        "Every move opens a square somewhere. Notice which one.",
        "Show me a plan. I'll show you the counterplay.",
        "The center is valuable. The edges are dangerous. Your choice.",
        "I'll give you the first move. That's the only free one.",
        "You go first. Wouldn't want you complaining about the coin flip when you lose.",
        "Drop a piece. Let's see how fast you throw this game.",
        "First turn's yours. Enjoy the only moment you aren't losing.",
        "Make your move, baldass. Let's get this beatdown started."
    ]), 'green');
}

function getWinTaunt(aiCol) {
    return fmt(pick([
       `${col(aiCol)}. FOUR IN A ROW. KNEEL.`,
        `GAME. ${col(aiCol)} FINISHED IT. YOU NEVER STOOD A CHANCE.`,
        `CONNECTED. IT'S OVER. YOU WERE OUT OF YOUR DEPTH FROM THE START.`,
        `THAT'S FOUR. ${col(aiCol)} SEALED YOUR FATE. KNOW YOUR PLACE.`,
        `DONE. YOU WERE THREE MOVES BEHIND THE ENTIRE GAME!1!`,
        'EZ',
        'BALD DIFF',
        "PATHETIC",
        `HOLD THAT L. ${col(aiCol)} JUST HUMILIATED YOU.`,
        `FOUR IN A ROW AT ${col(aiCol)}. UNINSTALL DISCORD.`,
        'SKILL ISSUE',
        'TOO FREE',
        `SIT DOWN. ${col(aiCol)}. DID YOU EVEN TRY??`,
        `MY CPU DIDN'T EVEN WARM UP FOR THAT`
    ]), 'red');
}

function getLossTaunt(playerCol) {
    return fmt(pick([
        `...${col(playerCol)}. Hm. I let my guard down. It won't happen again.`,
        `You got me. Enjoy it. It's the last time.`,
        `${col(playerCol)} connected. Fine. Rematch. Now.`,
        `That one's yours. I'll remember this.`,
        `Don't get cocky. One win means nothing.`,
        `I'd blame jungle`,
        `Lag. Obviously lag. Rematch me right now.`,
        `A blind squirrel finds a nut once in a while. ${col(playerCol)} was pure luck.`,
        `You just peaked. Screenshot it, you're never beating me again.`,
        `Enjoy that fluke at ${col(playerCol)}. Run it back if you're not scared.`
    ]), 'yellow');
}

function getForfeitTaunt() {
    return fmt(pick([
        "Leaving? Smart. You knew where this was going.",
        "Forfeit accepted. That might be the best decision you've made all game HAHA.",
        "Running away? At least you know your limits.",
        "Gone already? I wasn't even trying yet.",
        "Wise choice. Saved yourself the embarrassment.",
        "Ragequitting Connect 4? Actually pathetic lmao.",
        "Waving the white flag already? Weak.",
        "Counts as a win for me. Take the walk of shame.",
        "Scared of losing in four more moves so you dipped? Classic."
    ]), 'yellow');
}
//
function getNightmareTaunt(situation = 'turn', ctx = {}) {
    switch (situation) {
        case 'start':
            return getStartTaunt();
        case 'win':
            return getWinTaunt(ctx.aiCol ?? 3);
        case 'loss':
            return getLossTaunt(ctx.playerCol ?? 3);
        case 'forfeit':
            return getForfeitTaunt();
        case 'turn':
        default:
            return getTurnTaunt(ctx);
    }
}
//
module.exports = {
    getNightmareTaunt
};

// contributors: @relentiousdragon
