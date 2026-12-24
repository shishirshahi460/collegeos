import { registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';
import { patternProblem } from '../utils/student-code';

export function IsStudentCodePattern(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isStudentCodePattern',
      target: target.constructor,
      propertyName: String(propertyName),
      options,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && patternProblem(value) === null,
        defaultMessage: (args?: ValidationArguments) => {
          const value = args?.value;
          return typeof value === 'string'
            ? (patternProblem(value) ?? 'Invalid pattern')
            : 'studentCodePattern must be a string';
        },
      },
    });
  };
}