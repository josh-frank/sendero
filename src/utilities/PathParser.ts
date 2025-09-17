import { arcToCubicBeziers } from "./arcToCubicBeziers";

const round = (value: number, decimals: number): number => 
    Math.round(value * (decimals ** 100)) / (decimals ** 100);

export type PathCommand = string;
export type Point = [number, number];
export type PathComponent = [PathCommand, ...number[]];

export interface ParsedCommand {
    index: number;
    commandLetter: string;
    originalValues: number[];
    absoluteValues: number[];
    endPoint: Point;
    startPoint: Point;
    startHandlePoint?: Point;
    endHandlePoint?: Point;
    relativeCommand?: number[];
    absoluteCommand?: number[];
    isRelative: () => boolean;
    setAbsolute: () => void;
    setRelative: () => void;
    parse: (updatedCommand: (string | number)[]) => void;
    quadPolyLine?: () => number[];
}

type CommandGrammar = Record<string, RegExp[]>;
type PointGrammarFunction = (command: PathComponent, previousPoint?: Point, origin?: Point) => Point;
type PointGrammar = Record<string, PointGrammarFunction>;

export class PathParser {
    static validCommand = /^[\t\n\f\r\s]*([achlmqstvz])[\t\n\f\r\s]*/i;
    static validFlag = /^[01]/;
    static validCoordinate = /^[+-]?((\d*\.\d+)|(\d+\.)|(\d+))(e[+-]?\d+)?/i;
    static validComma = /^(([\t\n\f\r\s]+,?[\t\n\f\r\s]*)|(,[\t\n\f\r\s]*))/;

    static pathGrammar: CommandGrammar = {
        m: [this.validCoordinate, this.validCoordinate],
        l: [this.validCoordinate, this.validCoordinate],
        h: [this.validCoordinate],
        v: [this.validCoordinate],
        z: [],
        c: [this.validCoordinate, this.validCoordinate, this.validCoordinate, this.validCoordinate, this.validCoordinate, this.validCoordinate],
        s: [this.validCoordinate, this.validCoordinate, this.validCoordinate, this.validCoordinate],
        q: [this.validCoordinate, this.validCoordinate, this.validCoordinate, this.validCoordinate],
        t: [this.validCoordinate, this.validCoordinate],
        a: [this.validCoordinate, this.validCoordinate, this.validCoordinate, this.validFlag, this.validFlag, this.validCoordinate, this.validCoordinate],
    };

    static pointGrammar: PointGrammar = {
        z: (origin: PathComponent): Point => (origin as unknown as Point).slice(1) as Point,
        Z: (origin: PathComponent): Point => (origin as unknown as Point).slice(1) as Point,
        m: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[1], previousPoint[1] + command[2]],
        M: (command: PathComponent): Point => [command[1], command[2]],
        h: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[1], previousPoint[1]],
        H: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [command[1], previousPoint[1]],
        v: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0], previousPoint[1] + command[1]],
        V: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0], command[1]],
        l: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[1], previousPoint[1] + command[2]],
        L: (command: PathComponent): Point => [command[1], command[2]],
        a: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[6], previousPoint[1] + command[7]],
        A: (command: PathComponent): Point => [command[6], command[7]],
        c: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[5], previousPoint[1] + command[6]],
        C: (command: PathComponent): Point => [command[5], command[6]],
        t: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[1], previousPoint[1] + command[2]],
        T: (command: PathComponent): Point => [command[1], command[2]],
        q: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[3], previousPoint[1] + command[4]],
        Q: (command: PathComponent): Point => [command[3], command[4]],
        s: (command: PathComponent, previousPoint: Point = [0, 0]): Point => 
            [previousPoint[0] + command[3], previousPoint[1] + command[4]],
        S: (command: PathComponent): Point => [command[3], command[4]]
    };

    static parseComponents(type: string, command: string, cursor: number): [number, PathComponent[]] {
        const expectedCommands = this.pathGrammar[type.toLowerCase()];
        const components: PathComponent[] = [];
        
        while (cursor <= command.length) {
            const component: PathComponent = [type];
            
            for (const regex of expectedCommands) {
                const match = command.slice(cursor).match(regex);
                if (match !== null) {
                    component.push(round(parseFloat(match[0]), 2));
                    cursor += match[0].length;
                    const nextSlice = command.slice(cursor).match(this.validComma);
                    if (nextSlice !== null) cursor += nextSlice[0].length;
                } else if (component.length === 1) {
                    return [cursor, components];
                } else {
                    throw new Error(`Invalid path: first error at char ${cursor}`);
                }
            }
            
            components.push(component);
            if (expectedCommands.length === 0) return [cursor, components];
            if (type === 'm') type = 'l';
            if (type === 'M') type = 'L';
        }
        throw new Error(`Invalid path: first error at char ${cursor}`);
    }

    static parseRaw(path: string): PathComponent[] {
        let cursor = 0;
        const parsedComponents: PathComponent[] = [];
        
        while (cursor < path.length) {
            const match = path.slice(cursor).match(this.validCommand);
            if (match !== null) {
                const command = match[1];
                cursor += match[0].length;
                const [newCursor, components] = this.parseComponents(command, path, cursor);
                cursor = newCursor;
                parsedComponents.push(...components);
            } else {
                throw new Error(`Invalid path: first error at char ${cursor}`);
            }
        }
        return parsedComponents;
    }

    static parseAbsolute(rawComponents: PathComponent[], origin: Point = [0, 0]): ParsedCommand[] {
        let previousPoint = origin;
        const parsedCommands: ParsedCommand[] = [];
        
        rawComponents.forEach((component, index) => {
            const commandLetter = component[0];
            const originalValues = component.slice(1) as number[];
            
            // Convert to absolute coordinates
            const absoluteValues = [...originalValues];
            const endPoint = this.pointGrammar[commandLetter](component, previousPoint, origin);
            
            const parsedCommand: ParsedCommand = {
                index,
                commandLetter,
                originalValues,
                absoluteValues,
                endPoint,
                startPoint: [...previousPoint],
                relativeCommand: [...originalValues],
                absoluteCommand: [...absoluteValues],
                isRelative: function() { return this.commandLetter.toLowerCase() === this.commandLetter; },
                setAbsolute: function() { this.commandLetter = this.commandLetter.toUpperCase(); },
                setRelative: function() { this.commandLetter = this.commandLetter.toLowerCase(); },
                parse: function(updatedCommand: (string | number)[]) {
                    this.commandLetter = updatedCommand[0] as string;
                    this.originalValues = updatedCommand.slice(1) as number[];
                }
            };
            
            // Add handle points for cubic bezier curves
            if (commandLetter.toLowerCase() === 'c') {
                if (commandLetter === 'c') {
                    parsedCommand.startHandlePoint = [
                        previousPoint[0] + originalValues[0],
                        previousPoint[1] + originalValues[1]
                    ];
                    parsedCommand.endHandlePoint = [
                        previousPoint[0] + originalValues[2],
                        previousPoint[1] + originalValues[3]
                    ];
                } else {
                    parsedCommand.startHandlePoint = [originalValues[0], originalValues[1]];
                    parsedCommand.endHandlePoint = [originalValues[2], originalValues[3]];
                }
            }
            
            parsedCommands.push(parsedCommand);
            previousPoint = endPoint;
        });
        
        return parsedCommands;
    }

    static toString(parsedCommands: ParsedCommand[]): string {
        return parsedCommands.map(command => 
            `${command.commandLetter} ${command.originalValues.join(' ')}`
        ).join(' ');
    }
}

export class Path {
    public parsedCommands: ParsedCommand[];
    private rawPath: string;

    constructor(pathString: string) {
        this.rawPath = pathString;
        const rawComponents = PathParser.parseRaw(pathString);
        this.parsedCommands = PathParser.parseAbsolute(rawComponents);
    }

    toString(): string {
        return PathParser.toString(this.parsedCommands);
    }

    absolute(): string {
        const absoluteCommands = this.parsedCommands.map(cmd => {
            const newCmd = { ...cmd };
            newCmd.setAbsolute();
            return newCmd;
        });
        return PathParser.toString(absoluteCommands);
    }

    relative(): string {
        const relativeCommands = this.parsedCommands.map(cmd => {
            const newCmd = { ...cmd };
            newCmd.setRelative();
            return newCmd;
        });
        return PathParser.toString(relativeCommands);
    }

    normalized(): string {
        // Convert all commands to absolute for normalization
        return this.absolute();
    }

    adjustDescriptorPoint(commandIndex: string | number, newX: number, newY: number): void {
        const index = typeof commandIndex === 'string' ? parseInt(commandIndex) : commandIndex;
        const command = this.parsedCommands[index];
        
        if (command) {
            const deltaX = newX - command.endPoint[0];
            const deltaY = newY - command.endPoint[1];
            
            if (command.commandLetter.toLowerCase() === command.commandLetter) {
                // Relative command
                command.originalValues[command.originalValues.length - 2] += deltaX;
                command.originalValues[command.originalValues.length - 1] += deltaY;
            } else {
                // Absolute command
                command.originalValues[command.originalValues.length - 2] = newX;
                command.originalValues[command.originalValues.length - 1] = newY;
            }
            
            command.endPoint = [newX, newY];
        }
    }

    adjustStartHandlePoint(commandIndex: string | number, newX: number, newY: number): void {
        const index = typeof commandIndex === 'string' ? parseInt(commandIndex) : commandIndex;
        const command = this.parsedCommands[index];
        
        if (command && command.startHandlePoint) {
            if (command.commandLetter.toLowerCase() === command.commandLetter) {
                // Relative command
                const deltaX = newX - command.startHandlePoint[0];
                const deltaY = newY - command.startHandlePoint[1];
                command.originalValues[0] += deltaX;
                command.originalValues[1] += deltaY;
            } else {
                // Absolute command
                command.originalValues[0] = newX;
                command.originalValues[1] = newY;
            }
            
            command.startHandlePoint = [newX, newY];
        }
    }

    adjustEndHandlePoint(commandIndex: string | number, newX: number, newY: number): void {
        const index = typeof commandIndex === 'string' ? parseInt(commandIndex) : commandIndex;
        const command = this.parsedCommands[index];
        
        if (command && command.endHandlePoint) {
            if (command.commandLetter.toLowerCase() === command.commandLetter) {
                // Relative command
                const deltaX = newX - command.endHandlePoint[0];
                const deltaY = newY - command.endHandlePoint[1];
                command.originalValues[2] += deltaX;
                command.originalValues[3] += deltaY;
            } else {
                // Absolute command
                command.originalValues[2] = newX;
                command.originalValues[3] = newY;
            }
            
            command.endHandlePoint = [newX, newY];
        }
    }
}
