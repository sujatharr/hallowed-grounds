import {containedIn,sharesInterior,maxOvershoot} from './src/geometry.ts';
const lot=[[0,0],[10,0],[10,10],[0,10]];
console.log(containedIn([[1,1],[2,1],[2,2]],lot),containedIn([[1,1],[11.5,1],[11.5,2],[1,2],[1,1]],lot),containedIn([[0,0],[10,0],[10,10],[0,10]],lot));
console.log(maxOvershoot([[1,1],[11.5,1],[11.5,2],[1,2]],lot),sharesInterior([[0,0],[2,0],[2,2],[0,2]],[[2,0],[4,0],[4,2],[2,2]]));
console.log(containedIn([[1,1],[3,3],[3,1],[1,3]],lot));
