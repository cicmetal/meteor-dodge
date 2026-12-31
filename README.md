# Meteor Dodge

A dodgeball arcade game for the browser: six teams, two super throws per player and a team power.

**Play it: https://cicmetal.github.io/meteor-dodge/**

- World tour, quick match, two players on one screen, and online versus
- Keyboard, gamepad or touch

## Online versus

One player hosts and sends the invite link or the four-letter code. The browsers connect directly to each other (WebRTC), so each player's browser can see the other's internet address. The public [PeerJS](https://peerjs.com) service introduces them. Some networks block direct connections.

## Run it yourself

There is no build step. Serve this folder with any web server, for example:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## Uses

- [Three.js](https://threejs.org) (MIT), loaded from jsDelivr
- [PeerJS](https://peerjs.com) 1.5.5 (MIT), in `game/peerjs.min.js`
- Fonts from Google Fonts
