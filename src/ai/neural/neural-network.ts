/**
 * Red neuronal implementada en TypeScript puro - Sin dependencias externas
 * Arquitectura: MLP con retropropagación manual
 * Completamente local y ligera
 */

/**
 * Configuración de la red neuronal
 */
export interface NeuralNetworkConfig {
  inputSize: number;
  hiddenLayers: number[];
  outputSize: number;
  learningRate: number;
}

/**
 * Red neuronal feedforward con retropropagación
 */
export class SimpleNeuralNetwork {
  private weights: number[][][]; // weights[layer][neuron][input]
  private biases: number[][]; // biases[layer][neuron]
  private config: NeuralNetworkConfig;

  constructor(config: NeuralNetworkConfig) {
    this.config = config;
    this.weights = [];
    this.biases = [];
    this.initializeWeights();
  }

  /**
   * Inicializa pesos con Xavier/Glorot initialization
   */
  private initializeWeights(): void {
    const layerSizes = [
      this.config.inputSize,
      ...this.config.hiddenLayers,
      this.config.outputSize
    ];

    for (let l = 0; l < layerSizes.length - 1; l++) {
      const inputSize = layerSizes[l];
      const outputSize = layerSizes[l + 1];

      // Xavier initialization: limit = sqrt(6 / (fan_in + fan_out))
      const limit = Math.sqrt(6 / (inputSize + outputSize));

      const layerWeights: number[][] = [];
      const layerBiases: number[] = [];

      for (let j = 0; j < outputSize; j++) {
        const neuronWeights: number[] = [];
        for (let i = 0; i < inputSize; i++) {
          neuronWeights.push((Math.random() * 2 - 1) * limit);
        }
        layerWeights.push(neuronWeights);
        layerBiases.push(0);
      }

      this.weights.push(layerWeights);
      this.biases.push(layerBiases);
    }
  }

  /**
   * Función de activación ReLU
   */
  private relu(x: number): number {
    return Math.max(0, x);
  }

  /**
   * Derivada de ReLU
   */
  private reluDerivative(x: number): number {
    return x > 0 ? 1 : 0;
  }

  /**
   * Función de activación Softmax
   */
  private softmax(inputs: number[]): number[] {
    const maxInput = Math.max(...inputs);
    const exps = inputs.map(x => Math.exp(x - maxInput));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map(x => x / sum);
  }

  /**
   * Función de activación Tanh
   */
  private tanh(x: number): number {
    return Math.tanh(x);
  }

  /**
   * Forward pass: predice la salida para una entrada dada
   */
  predict(input: number[]): { policy: number[]; value: number } {
    let current = input;
    const activations: number[][] = [current];
    const preActivations: number[][] = [];

    // Forward por todas las capas
    for (let l = 0; l < this.weights.length; l++) {
      const layerWeights = this.weights[l];
      const layerBiases = this.biases[l];
      const next: number[] = [];

      const preAct: number[] = [];
      for (let j = 0; j < layerWeights.length; j++) {
        let sum = layerBiases[j];
        for (let i = 0; i < current.length; i++) {
          sum += layerWeights[j][i] * current[i];
        }
        preAct.push(sum);

        // Aplicar activación
        if (l < this.weights.length - 1) {
          // Capas ocultas: ReLU
          next.push(this.relu(sum));
        } else {
          // Última capa: depende de la salida
          next.push(sum);
        }
      }

      preActivations.push(preAct);
      current = next;
      activations.push(current);
    }

    // Separar policy y value de la salida
    // Asumimos que las últimas 2 neuronas son: policy (distribución) y value (escalar)
    const policySize = this.config.outputSize - 1;
    const policyInputs = current.slice(0, policySize);
    const valueInput = current[policySize];

    const policy = this.softmax(policyInputs);
    const value = this.tanh(valueInput);

    return { policy, value };
  }

  /**
   * Entrena con un batch de datos usando retropropagación
   */
  train(
    inputs: number[][],
    targetPolicies: number[][],
    targetValues: number[],
    epochs: number = 10
  ): { loss: number[] } {
    const losses: number[] = [];

    for (let epoch = 0; epoch < epochs; epoch++) {
      let totalLoss = 0;

      for (let sample = 0; sample < inputs.length; sample++) {
        const input = inputs[sample];
        const targetPolicy = targetPolicies[sample];
        const targetValue = targetValues[sample];

        // Forward pass con cache
        const { activations, preActivations } = this.forwardWithCache(input);

        // Calcular pérdida
        const policySize = this.config.outputSize - 1;
        const predictedPolicy = this.softmax(
          activations[activations.length - 1].slice(0, policySize)
        );
        const predictedValue = this.tanh(
          activations[activations.length - 1][policySize]
        );

        // Cross-entropy loss para policy
        let policyLoss = 0;
        for (let i = 0; i < policySize; i++) {
          if (targetPolicy[i] > 0) {
            policyLoss -= targetPolicy[i] * Math.log(predictedPolicy[i] + 1e-10);
          }
        }

        // MSE loss para value
        const valueLoss = (predictedValue - targetValue) ** 2;

        const loss = policyLoss + 0.5 * valueLoss;
        totalLoss += loss;

        // Backward pass
        this.backward(
          input,
          targetPolicy,
          targetValue,
          activations,
          preActivations
        );
      }

      losses.push(totalLoss / inputs.length);
    }

    return { loss: losses };
  }

  /**
   * Forward pass con cache para retropropagación
   */
  private forwardWithCache(input: number[]): {
    activations: number[][];
    preActivations: number[][];
  } {
    const activations: number[][] = [input];
    const preActivations: number[][] = [];
    let current = input;

    for (let l = 0; l < this.weights.length; l++) {
      const layerWeights = this.weights[l];
      const layerBiases = this.biases[l];
      const next: number[] = [];
      const preAct: number[] = [];

      for (let j = 0; j < layerWeights.length; j++) {
        let sum = layerBiases[j];
        for (let i = 0; i < current.length; i++) {
          sum += layerWeights[j][i] * current[i];
        }
        preAct.push(sum);

        if (l < this.weights.length - 1) {
          next.push(this.relu(sum));
        } else {
          next.push(sum);
        }
      }

      preActivations.push(preAct);
      current = next;
      activations.push(current);
    }

    return { activations, preActivations };
  }

  /**
   * Retropropagación manual
   */
  private backward(
    _input: number[],
    targetPolicy: number[],
    targetValue: number,
    activations: number[][],
    preActivations: number[][]
  ): void {
    const policySize = this.config.outputSize - 1;
    const output = activations[activations.length - 1];

    // Gradientes de la salida
    const predictedPolicy = this.softmax(output.slice(0, policySize));
    const predictedValue = this.tanh(output[policySize]);

    // Gradiente de policy (cross-entropy con softmax)
    const policyGradients: number[] = [];
    for (let i = 0; i < policySize; i++) {
      policyGradients.push(predictedPolicy[i] - (targetPolicy[i] || 0));
    }

    // Gradiente de value (MSE con tanh)
    const valueGradient = (predictedValue - targetValue) * (1 - predictedValue ** 2);

    // Gradiente completo de la salida
    const outputGradient = [...policyGradients, valueGradient];

    // Retropropagar por las capas
    let gradient = outputGradient;

    for (let l = this.weights.length - 1; l >= 0; l--) {
      const layerWeights = this.weights[l];
      const layerActivations = activations[l];

      const weightGradients: number[][] = [];
      const biasGradients: number[] = [];
      const nextGradient: number[] = new Array(layerActivations.length).fill(0);

      for (let j = 0; j < layerWeights.length; j++) {
        const grad = gradient[j];
        const weightGrad: number[] = [];

        for (let i = 0; i < layerActivations.length; i++) {
          weightGrad.push(grad * layerActivations[i]);
          nextGradient[i] += grad * layerWeights[j][i];
        }

        weightGradients.push(weightGrad);
        biasGradients.push(grad);
      }

      // Aplicar gradiente a la función de activación (excepto última capa)
      if (l > 0) {
        const prevPreActivations = preActivations[l - 1] || [];
        for (let i = 0; i < nextGradient.length; i++) {
          const preAct = prevPreActivations[i] || 0;
          nextGradient[i] *= this.reluDerivative(preAct);
        }
      }

      // Actualizar pesos
      for (let j = 0; j < layerWeights.length; j++) {
        for (let i = 0; i < layerWeights[j].length; i++) {
          this.weights[l][j][i] -= this.config.learningRate * weightGradients[j][i];
        }
        this.biases[l][j] -= this.config.learningRate * biasGradients[j]!;
      }

      gradient = nextGradient;
    }
  }

  /**
   * Guarda los pesos como JSON
   */
  saveWeights(): string {
    return JSON.stringify({
      weights: this.weights,
      biases: this.biases,
      config: this.config
    });
  }

  /**
   * Carga pesos desde JSON
   */
  loadWeights(json: string): void {
    const data = JSON.parse(json);
    this.weights = data.weights;
    this.biases = data.biases;
    this.config = data.config;
  }

  /**
   * Obtiene la configuración
   */
  getConfig(): NeuralNetworkConfig {
    return this.config;
  }
}

/**
 * Crea configuración por defecto
 */
export function createDefaultConfig(): NeuralNetworkConfig {
  return {
    inputSize: 800,
    hiddenLayers: [256, 128, 64],
    outputSize: 4097, // 4096 políticas + 1 valor
    learningRate: 0.001
  };
}
