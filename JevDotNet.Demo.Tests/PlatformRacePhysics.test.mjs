import { test } from "node:test";
import assert from "node:assert/strict";
import { RacePhysics, makeTower, wrappedDistance } from "../JevDotNet.Demo/Components/Race/RaceBoard.razor.js";

const step = 1 / 120;

test("the shared seeded tower is repeatable and steering uses the short path across an edge", () => {
    assert.deepEqual(makeTower(), makeTower());
    assert.notDeepEqual(makeTower(), makeTower(7));
    assert.equal(wrappedDistance(390, 10), 20);
    assert.equal(wrappedDistance(10, 390), -20);
});

test("a delayed reply costs bounces while the other dog progresses to a win", () => {
    const hops = [];
    let tick = 0;
    const game = new RacePhysics(1, 500, hop => hops.push({ hop, due: tick + (hop.racer === 0 ? 126 : 0) }));
    game.start();
    assert.deepEqual(hops[0].hop.options, hops[1].hop.options);
    for (; tick < 120 * 120 && game.winner === null; tick++) {
        for (const reply of hops.splice(0)) {
            const { hop, due } = reply;
            if (due > tick) hops.push(reply);
            else assert.equal(game.queue(hop.racer, hop.id, hop.options.at(-1).id), true);
        }
        game.advance(step);
    }
    const update = game.update();
    assert.equal(update.winner, 1);
    assert.equal(update.racers[1].score, 500);
    assert.ok(update.racers[1].bones > 0);
    assert.ok(update.racers[0].score > 0 && update.racers[0].score < 500);
    assert.ok(update.racers[0].waits > update.racers[1].waits);
    assert.ok(update.racers.every(racer => racer.misses === 0));
});

test("the model is never offered a stay, a platform above the apex, or a jump too far sideways", () => {
    const tower = [
        { id: 0, x: 200, y: 0, bone: false },
        { id: 1, x: 310, y: 100, bone: true },
        { id: 2, x: 0, y: 175, bone: false },
        { id: 3, x: 200, y: 195, bone: false }
    ];
    const hops = [];
    const game = new RacePhysics(1, 500, hop => hops.push(hop), tower);
    game.start();
    assert.deepEqual(hops[0].options, [{ id: 1, climb: 100, horizontal: 110 }]);
    assert.equal(game.queue(0, hops[0].id, 0), false);
    assert.equal(game.queue(1, hops[1].id, 2), false);
});

test("every rung offers multiple choices that land as promised, including from platform edges", () => {
    const tower = makeTower();
    for (const origin of tower.filter(p => p.y < 5000)) {
        for (const offset of [-45, 0, 45]) {
            let hop;
            const game = new RacePhysics(1, 500, request => { hop = request; }, tower);
            const dog = game.dogs[0];
            const start = { origin, x: (origin.x + offset + 400) % 400, y: origin.y, vy: dog.vy, score: 0 };
            Object.assign(dog, start);
            game.request(dog);
            assert.ok(hop?.options.length >= 2 && hop.options.length <= 5, `choices from P${origin.id}, offset ${offset}`);
            for (const option of hop.options) {
                Object.assign(dog, start);
                game.request(dog);
                assert.equal(game.queue(0, hop.id, option.id), true);
                for (let i = 0; i < 240 && dog.origin === origin; i++) game.advance(step);
                assert.equal(dog.origin.id, option.id, `P${origin.id} to P${option.id}, offset ${offset}`);
                assert.equal(dog.misses, 0);
            }
        }
    }
});

test("the denser tower offers more choices and rarely puts the best climb directly overhead", () => {
    const tower = makeTower();
    const origins = tower.filter(p => p.y < 5000);
    let choiceCount = 0;
    let overheadCount = 0;
    let options;
    const game = new RacePhysics(1, 500, hop => { options = hop.options; }, tower);
    const dog = game.dogs[0];

    for (const origin of origins) {
        Object.assign(dog, { origin, x: origin.x });
        game.request(dog);
        choiceCount += options.length;
        const bestClimb = Math.max(...options.map(option => option.climb));
        // Use the landing radius and include nearly as high choices a racer might prefer.
        if (options.some(option => option.climb >= bestClimb - 10 && Math.abs(option.horizontal) <= 45)) overheadCount++;
    }

    assert.ok(choiceCount / origins.length >= 3, `averaged ${choiceCount / origins.length} choices`);
    assert.ok(overheadCount / origins.length <= 0.1, `near-best overhead climbs at ${overheadCount} of ${origins.length} rungs`);
});
