import {
  CreateUsuarioDto,
  IUsuarioRepository,
} from "../interfaces/IUsuariosRepository";

export class UsuariosService {
  constructor(private readonly usuarioRepository: IUsuarioRepository) {}

  async create(data: CreateUsuarioDto) {
    return this.usuarioRepository.create(data);
  }

  async findOne(numero: string) {
    return this.usuarioRepository.findOne(numero);
  }

  // Duas mensagens quase simultâneas do mesmo número podem passar ambas pelo
  // findOne (null) e tentar criar: a segunda estoura a unique de `numero`.
  // Nesse caso o usuário já existe — só busca de novo.
  async findOrCreate(data: CreateUsuarioDto) {
    const existente = await this.usuarioRepository.findOne(data.numero);
    if (existente) return existente;

    try {
      return await this.usuarioRepository.create(data);
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") {
        const criadoEmParalelo = await this.usuarioRepository.findOne(
          data.numero,
        );
        if (criadoEmParalelo) return criadoEmParalelo;
      }
      throw error;
    }
  }
}
